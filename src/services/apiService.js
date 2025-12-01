/**
 * =====================================================
 * API Service - Centralized HTTP Request Handler
 * =====================================================
 * Features:
 * - Auto retry with exponential backoff
 * - Request deduplication for GET requests
 * - Automatic session & token management
 * - Support for internal & third-party APIs
 * =====================================================
 */

import axios from "axios";
import { STORAGE } from "../constants/storageKeys";
import { BASE_URL } from "../config/apiConfig";
import { CONSTANTS } from "../constants/appConstants";
import { getItem, setItem } from "../utils/localStorageUtils";

// =====================================================
// CONFIGURATION
// =====================================================

const REQUEST_TIMEOUT = CONSTANTS.REQUEST_TIMEOUT || 30000; // 30 seconds

const RETRY_CONFIG = {
    MAX_RETRIES: 1,               // Max retry attempts
    INITIAL_DELAY: 2000,          // 2 seconds
    MAX_DELAY: 20000,             // 20 seconds max
    BACKOFF_MULTIPLIER: 2,        // Exponential multiplier
};

// =====================================================
// SESSION MANAGEMENT
// =====================================================

/**
 * Logout user - clears all storage and redirects to home
 */
export const sessionLogout = async () => {
    localStorage.clear();
    sessionStorage.clear();
    window.location.href = "/";
};

/**
 * Track session activity by storing current timestamp
 */
const startSessionTime = () => {
    setItem(STORAGE.SESSION_TIME, new Date().getTime().toString());
};

// =====================================================
// REQUEST DEDUPLICATION (Prevents duplicate GET calls)
// =====================================================

const pendingRequests = new Map(); // Stores in-flight requests

/**
 * Generate unique key for request caching
 * GET requests: uses URL + params
 * Other methods: uses timestamp to avoid caching
 */
const getRequestKey = (url, method, data) => {
    if (method === "get") {
        return `${method}:${url}:${JSON.stringify(data)}`;
    }
    return `${method}:${url}:${Date.now()}`; // POST/PUT/DELETE not cached
};

// =====================================================
// RETRY UTILITIES
// =====================================================

/**
 * Check if error is worth retrying (network/timeout issues)
 */
const isRetryableError = (error) => {
    // Network errors (no response from server)
    if (!error.response && (
        error.code === 'ECONNABORTED' ||
        error.code === 'ETIMEDOUT' ||
        error.message?.includes('Network Error')
    )) {
        return true;
    }
    return false;
};

/**
 * Retry failed requests with exponential backoff
 * Delay grows: 2s → 4s → 8s (capped at 20s)
 */
const executeWithRetry = async (requestFn, retryCount = 0) => {
    try {
        return await requestFn();
    } catch (error) {
        // Don't retry if: not retryable OR max retries reached
        if (!isRetryableError(error) || retryCount >= RETRY_CONFIG.MAX_RETRIES) {
            throw error;
        }

        // Calculate exponential backoff delay
        const delay = Math.min(
            RETRY_CONFIG.INITIAL_DELAY * Math.pow(RETRY_CONFIG.BACKOFF_MULTIPLIER, retryCount),
            RETRY_CONFIG.MAX_DELAY
        );

        await new Promise(resolve => setTimeout(resolve, delay));
        return executeWithRetry(requestFn, retryCount + 1);
    }
};

// =====================================================
// CORE REQUEST EXECUTOR
// =====================================================

/**
 * Internal API request executor
 * Handles: headers, auth tokens, retry logic, session tracking
 */
const executeRequest = async (url, method, data, options, token) => {
    let headers = {};

    // Add user context headers
    const currentSpace = getItem(STORAGE.USER_CURRENT_SPACE);
    const userToken = getItem(STORAGE.USER_TOKEN);

    if (currentSpace) {
        headers.account_type = currentSpace;
    }
    if (token && userToken) {
        headers.authorization = `Bearer ${userToken}`;
    }

    const { signal, ...restOptions } = options;

    const config = {
        method,
        url: BASE_URL + url,  // Prepend base URL
        headers,
        timeout: REQUEST_TIMEOUT,
        signal,
        ...restOptions,
    };

    // Route params: GET/DELETE → query params, POST/PUT → body
    if (method === "get" || method === "delete") {
        if (Object.keys(restOptions).length > 0) {
            config.params = restOptions;
        }
    } else {
        if (data && Object.keys(data).length > 0) {
            config.data = data;
        }
    }

    startSessionTime(); // Track user activity

    return executeWithRetry(async () => {
        try {
            const response = await axios(config);
            if (response.status === 200 || response.status === 201) {
                return response.data;
            }
            return { data: null, message: CONSTANTS?.errMsg };
        } catch (err) {
            // Auto-logout on unauthorized
            if (err?.response?.status === 401) {
                sessionLogout();
            }
            throw err;
        }
    });
};

// =====================================================
// PUBLIC API FUNCTIONS
// =====================================================

/**
 * Internal API request handler (default export)
 * Auto-deduplicates GET requests to prevent duplicate calls
 * 
 * @param {string} url - API endpoint (e.g., '/users')
 * @param {string} method - HTTP method (get, post, put, delete)
 * @param {object} data - Request body (for POST/PUT)
 * @param {object} options - Additional axios options
 * @param {boolean} token - Include auth token (default: true)
 * @returns {Promise} API response data
 */
const globalRequest = async (
    url,
    method = "get",
    data = {},
    options = {},
    token = true
) => {
    // Deduplicate GET requests only
    if (method === "get") {
        const key = getRequestKey(url, method, options);

        // Return existing promise if same GET request is pending
        if (pendingRequests.has(key)) {
            return pendingRequests.get(key);
        }

        // Store new request promise
        const promise = executeRequest(url, method, data, options, token);
        pendingRequests.set(key, promise);
        promise.finally(() => pendingRequests.delete(key)); // Cleanup after completion
        return promise;
    }

    // POST/PUT/DELETE - execute directly (no deduplication)
    return executeRequest(url, method, data, options, token);
};

/**
 * Third-party API request handler (for external URLs)
 * Use this for APIs outside your BASE_URL
 * 
 * @param {string} url - Full external URL
 * @param {string} method - HTTP method
 * @param {object} headers - Custom headers
 * @param {object} data - Request body
 * @param {object} options - Additional axios options
 * @returns {Promise} API response data
 */
export const ThirdPartyRequest = async (
    url,
    method = "get",
    headers = {},
    data = {},
    options = {}
) => {
    if (!url) return;

    startSessionTime();

    const config = {
        method,
        url,  // Full URL (no BASE_URL prepended)
        headers,
        data,
        timeout: REQUEST_TIMEOUT,
        ...options,
    };

    return executeWithRetry(async () => {
        try {
            const response = await axios(config);
            if (response.status === 200 || response.status === 201) {
                return response.data;
            }
            return { data: null, message: CONSTANTS?.errMsg };
        } catch (err) {
            if (err?.response?.status === 401) {
                sessionLogout();
            }
            throw err;
        }
    });
};

export default globalRequest;
