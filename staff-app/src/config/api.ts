import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const API_ORIGIN = 'https://inmy-screen.onrender.com';
export const API_BASE_URL = `${API_ORIGIN}/api/v1`;
export const STAFF_TOKEN_KEY = 'ims_staff_token';
export const STAFF_USER_KEY = 'ims_staff_user';

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
});

api.interceptors.request.use(async (config) => {
  const token = await AsyncStorage.getItem(STAFF_TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});
