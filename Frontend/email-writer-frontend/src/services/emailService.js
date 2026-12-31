import { apiService } from './api';
import { API_ENDPOINTS } from '../utils/constants';

class EmailService {
  // What the email asks, with a few ways to answer each ask
  async findAsks(emailData) {
    try {
      return await apiService.post(API_ENDPOINTS.EMAIL.ASKS, emailData);
    } catch (error) {
      throw new Error(error.data?.details || error.message || 'Failed to read the email');
    }
  }

  // Generate multiple email replies
  async generateReplies(emailData) {
    try {
      return await apiService.post(API_ENDPOINTS.EMAIL.GENERATE, emailData);
    } catch (error) {
      throw new Error(error.data?.details || error.message || 'Failed to generate email replies');
    }
  }

  // Regenerate email replies with variations
  async regenerateReplies(emailData) {
    try {
      return await apiService.post(API_ENDPOINTS.EMAIL.REGENERATE, emailData);
    } catch (error) {
      throw new Error(error.data?.details || error.message || 'Failed to regenerate email replies');
    }
  }

  // Generate single email reply
  async generateSingleReply(emailData) {
    try {
      return await apiService.post(API_ENDPOINTS.EMAIL.GENERATE_SINGLE, emailData);
    } catch (error) {
      throw new Error(error.data?.details || error.message || 'Failed to generate email reply');
    }
  }
}

export const emailService = new EmailService();

// The same calls without an account, for the free trial. The server counts the tries by a cookie.
const guestPost = (endpoint, emailData) =>
  apiService.post(endpoint, emailData, { includeAuth: false, credentials: 'include' });

export const guestEmailService = {
  findAsks: (emailData) => guestPost(API_ENDPOINTS.GUEST.ASKS, emailData),
  generateReplies: (emailData) => guestPost(API_ENDPOINTS.GUEST.GENERATE, emailData),
  regenerateReplies: (emailData) => guestPost(API_ENDPOINTS.GUEST.REGENERATE, emailData)
};
