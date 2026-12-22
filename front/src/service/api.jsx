import axios from "axios";

export const SERVER_URL = import.meta.env.VITE_SERVER_URL ?? "http://localhost:3000";

const API = axios.create({ baseURL: `${SERVER_URL}/api` });

API.interceptors.request.use((config) => {
  const token = JSON.parse(localStorage.getItem("user"))?.token;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export default API;
