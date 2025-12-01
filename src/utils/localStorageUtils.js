// Simple non-encrypted localStorage helpers
export const getItem = (key) => localStorage.getItem(key);
export const setItem = (key, value) => localStorage.setItem(key, value);
export const removeItem = (key) => localStorage.removeItem(key);
export const clearStorage = () => {
    localStorage.clear();
    sessionStorage.clear();
};
