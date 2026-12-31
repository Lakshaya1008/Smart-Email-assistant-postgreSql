import { apiService } from './api';
import { API_ENDPOINTS } from '../utils/constants';
import { setStoredToken } from '../utils/storage';

class AuthService {
  // User login
  async login(credentials) {
    try {
      const response = await apiService.post(
        API_ENDPOINTS.AUTH.LOGIN, 
        credentials,
        { includeAuth: false }
      );
      
      // Store token
      if (response.token) {
        setStoredToken(response.token);
      }
      
      return response;
    } catch (error) {
      throw new Error(error.data?.reason || error.message || 'Login failed');
    }
  }

  // User registration
  async register(userData) {
    try {
      const response = await apiService.post(
        API_ENDPOINTS.AUTH.REGISTER, 
        userData,
        { includeAuth: false }
      );
      
      // Store token
      if (response.token) {
        setStoredToken(response.token);
      }
      
      return response;
    } catch (error) {
      throw new Error(error.data?.fieldErrors?.[0]?.message || error.data?.reason || error.message || 'Registration failed');
    }
  }

  async forgotPassword(email) {
    return this.postSignedOut(API_ENDPOINTS.AUTH.FORGOT, { email });
  }

  async resetPassword(token, password) {
    return this.postSignedOut(API_ENDPOINTS.AUTH.RESET, { token, password });
  }

  // Keeps the server's error code, and its wording for a refused field.
  async postSignedOut(endpoint, body) {
    try {
      return await apiService.post(endpoint, body, { includeAuth: false });
    } catch (error) {
      const failure = new Error(error.status
        ? error.data?.fieldErrors?.[0]?.message || error.message
        : "Couldn't reach the server. Please try again.");
      failure.code = error.data?.error;
      throw failure;
    }
  }

  // End the sign-in on the server too. Signing out here must work even if this fails.
  async logout() {
    try {
      await apiService.post(API_ENDPOINTS.AUTH.LOGOUT);
    } catch (error) {
      console.error('Server sign-out failed:', error.message);
    }
  }

  // Test authentication
  async testAuth() {
    try {
      // Add timeout to prevent hanging requests
      return await apiService.get(API_ENDPOINTS.AUTH.TEST, {}, { 
        includeAuth: true,
        timeout: 10000 // 10 second timeout
      });
    } catch (error) {
      console.error('Authentication test failed:', error.message || error);
      throw new Error('Authentication test failed: ' + (error.message || 'Unknown error'));
    }
  }
}

export const authService = new AuthService();