// Simple in-memory rate limiter per endpoint
const requestTimes = new Map();

export const rateLimiter = {
    // Minimum delay between requests to same endpoint (ms)
    MIN_DELAY: 100,

    async waitIfNeeded(url) {
        const now = Date.now();
        const lastTime = requestTimes.get(url) || 0;

        const timeSinceLast = now - lastTime;
        if (timeSinceLast < this.MIN_DELAY) {
            const delay = this.MIN_DELAY - timeSinceLast;
            await new Promise(resolve => setTimeout(resolve, delay));
        }

        requestTimes.set(url, Date.now());
    }
};
