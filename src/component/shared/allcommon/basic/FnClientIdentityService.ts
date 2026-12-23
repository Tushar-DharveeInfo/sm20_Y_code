import { getFirebaseServices } from '@n20a/libauth';
import { CloudRunClientService } from '@n20a/libfsdb';

/**
 * Creates a CloudRunClientService instance using the current Firebase user token
 * and runtime CLOUDRUN_URL configuration.
 */
export function createCloudRunClientService(): CloudRunClientService {
    const cfg = (window as Window & { APP_CONFIG?: Record<string, string> }).APP_CONFIG ?? {};
    const cloudRunUrl = cfg.CLOUDRUN_URL || (import.meta.env.DEV ? 'http://localhost:8080' : '');
    const getAuthToken = async (): Promise<string> => {
        const user = getFirebaseServices().auth.currentUser;
        if (!user) {
            throw new Error('User is not authenticated.');
        }
        return user.getIdToken();
    };
    return new CloudRunClientService(getAuthToken, cloudRunUrl);
}

/**
 * Extracts a readable error message from CloudRunClientService responses
 * (supporting `{ error: { message } }`, `{ error: string }`, and `{ message: string }`).
 */
export function extractClientIdentityError(res: unknown, fallback: string): string {
    if (!res || typeof res !== 'object') {
        return fallback;
    }
    const obj = res as Record<string, any>;
    const nested = obj.result && typeof obj.result === 'object' ? (obj.result as Record<string, any>) : obj;

    const errField = nested.error;
    const errText =
        typeof errField === 'string'
            ? errField.trim()
            : errField && typeof errField === 'object' && typeof errField.message === 'string'
                ? errField.message.trim()
                : '';
    const msgText = typeof nested.message === 'string' ? nested.message.trim() : '';

    if (errText && msgText && errText.toLowerCase() !== msgText.toLowerCase()) {
        return `${errText}: ${msgText}`;
    }
    return msgText || errText || fallback;
}
