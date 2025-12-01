// Base URLs for different environments
const ENV = process.env.NODE_ENV || "development";

const BASE_URLS = {
    development: "http://localhost:5000/api",           // Local backend
    staging: "https://api-staging.yourapp.com/api",
    production: "https://api.yourapp.com/api",
};

export const BASE_URL = BASE_URLS[ENV] || BASE_URLS.development;

// Optional: Export all for flexibility
export default BASE_URLS;
