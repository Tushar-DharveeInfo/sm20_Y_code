// src/api/api.ts - API service layer for sm20expserver
import { createAxiosInterceptor } from '@n20a/libaxios';

// const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/';
// const API_AUTH_TOKEN = import.meta.env.VITE_API_AUTH_TOKEN || null;

const appConfig =
  (window as Window & { APP_CONFIG?: Record<string, string>; appSettings?: Record<string, string> }).APP_CONFIG ??
  (window as Window & { appSettings?: Record<string, string> }).appSettings;

const API_BASE_URL = appConfig?.API_BASE_URL || '/';
const API_AUTH_TOKEN = appConfig?.API_AUTH_TOKEN|| null;

// Create axios instance via @n20a/libaxios with base configuration
const { axiosInstance: api } = createAxiosInterceptor({
  getSessionId: () => API_AUTH_TOKEN,
  getBaseApiUrl: () => API_BASE_URL,
  defaultTimeoutMs: 30000,
});

api.defaults.baseURL = API_BASE_URL;

// Request interceptor
api.interceptors.request.use(
  (config: { method?: string; url?: string }) => {
    // console.log(`API Request: ${config.method?.toUpperCase()} ${config.url}`);
    return config;
  },
  (error: unknown) => {
    console.error('API Request Error:', error);
    return Promise.reject(error);
  }
);

// Response interceptor
api.interceptors.response.use(
  (response: { status: number; config: { url?: string } }) => {
    // console.log(`API Response: ${response.status} ${response.config.url}`);
    return response;
  },
  (error: { response?: { data?: unknown }; message?: string }) => {
    console.error('API Response Error:', error.response?.data || error.message);
    return Promise.reject(error);
  }
);

export interface IApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
  timestamp?: string;
  rowsAffected?: number;
  count?: number;
  returnValue?: unknown;
  recordsets?: unknown[][];
}

const rmsdbapiService = {

  // Database - Using sm20expserver MSSQL routes
  async getDatabaseStatus() {
    const response = await api.get('/sm20expapi/mssql/connection-status');
    return response.data as IApiResponse;
  },

  async executeQuery(query: string, params?: Record<string, unknown>) {
    const response = await api.post('/sm20expapi/mssql/query', { query, params });
    return response.data as IApiResponse;
  },

  async executeStoredProcedure(name: string, params?: Record<string, unknown>, outputParams?: Record<string, string>) {
    const response = await api.post('/sm20expapi/mssql/procedure', { name, params, outputParams });
    return response.data as IApiResponse;
  },

  async executeFunction(name: string, params?: Record<string, unknown>) {
    const response = await api.post('/sm20expapi/mssql/function', { name, params });
    return response.data as IApiResponse;
  },
};

export default rmsdbapiService;
export { rmsdbapiService };
