/**
 * Simple object sanitizer - removes dangerous keys/values
 * Customize based on your security needs
 */
export const sanitizeObject = (obj) => {
    if (!obj || typeof obj !== "object") return obj;

    const dangerousKeys = [/script/i, /onload/i, /onerror/i, /javascript:/i];
    const result = { ...obj };

    Object.keys(result).forEach(key => {
        const value = result[key];

        // Remove dangerous keys
        if (dangerousKeys.some(regex => regex.test(key))) {
            delete result[key];
            return;
        }

        // Sanitize string values
        if (typeof value === "string") {
            result[key] = value
                .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
                .replace(/javascript:/gi, "")
                .replace(/on\w+=/gi, "");
        }
    });

    return result;
};
