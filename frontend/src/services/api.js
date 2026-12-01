import axios from 'axios';

export const API_ORIGIN = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

const api = axios.create({
    baseURL: `${API_ORIGIN}/api`,
});

api.interceptors.request.use((config) => {
    const token = localStorage.getItem('token');
    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
});

export const urlMidia = (caminho) => {
    if (!caminho) return '';
    if (/^https?:\/\//i.test(caminho)) return caminho;
    return `${API_ORIGIN}${caminho.startsWith('/') ? caminho : `/${caminho}`}`;
};

export default api;