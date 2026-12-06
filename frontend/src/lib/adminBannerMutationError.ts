import axios from 'axios';
import { getAdminBadRequestErrorMessage } from '@/lib/adminValidationError';

export type AdminBannerValidationKey =
  | 'imageRequired'
  | 'invalidTitle'
  | 'invalidImageUrl'
  | 'invalidAlt'
  | 'altBlank'
  | 'invalidLink'
  | 'invalidBannerSettings'
  | 'invalidStartsAt'
  | 'invalidEndsAt'
  | 'imageSourceConflict'
  | 'imageCannotBeCleared'
  | 'dateRangeInvalid'
  | 'invalidImageFormat'
  | 'imageTooLarge'
  | 'imageNotApproved'
  | 'animatedImage'
  | 'corruptedImage'
  | 'imageUnavailable';

type ValidationTranslator = (key: AdminBannerValidationKey) => string;

const BANNER_EXACT_ERRORS: Record<string, AdminBannerValidationKey> = {
  'Banner image must be a public HTTPS URL or an approved public asset URL':
    'invalidImageUrl',
  'Banner image must use PUBLIC_API_URL and an approved static image path':
    'imageNotApproved',
  'Banner link must be a safe root-relative path or a public HTTPS URL':
    'invalidLink',
  'Banner alt must not be blank': 'altBlank',
  'startsAt must be a valid ISO datetime with timezone': 'invalidStartsAt',
  'endsAt must be a valid ISO datetime with timezone': 'invalidEndsAt',
  'endsAt must be later than startsAt': 'dateRangeInvalid',
  'Banner image is required': 'imageRequired',
  'Image file is required': 'imageRequired',
  'Banner image URL cannot be null': 'imageCannotBeCleared',
  'Provide either an image URL or an image file, not both':
    'imageSourceConflict',
  'Only JPEG, PNG, WebP and AVIF images are allowed': 'invalidImageFormat',
  'Animated images, including APNG, are not supported': 'animatedImage',
  'Animated images are not supported': 'animatedImage',
  'Invalid or corrupted image content': 'corruptedImage',
  'Banner image no longer exists; upload it again': 'imageUnavailable',
  'Banner image is being removed; upload it again': 'imageUnavailable',
};

const getBannerValidationKey = (
  message: string,
): AdminBannerValidationKey | undefined => {
  if (Object.hasOwn(BANNER_EXACT_ERRORS, message)) {
    return BANNER_EXACT_ERRORS[message];
  }

  if (message.startsWith('title ')) return 'invalidTitle';
  if (message.startsWith('image ')) return 'invalidImageUrl';
  if (message.startsWith('alt ')) return 'invalidAlt';
  if (message.startsWith('link ')) return 'invalidLink';
  if (message.startsWith('isActive ') || message.startsWith('sortOrder ')) {
    return 'invalidBannerSettings';
  }
  if (message.startsWith('startsAt ')) return 'invalidStartsAt';
  if (message.startsWith('endsAt ')) return 'invalidEndsAt';

  return undefined;
};

export function getAdminBannerMutationErrorMessage(
  error: unknown,
  fallback: string,
  translateValidation: ValidationTranslator,
): string {
  // Oversized uploads are rejected with 413 by the API or by the proxy.
  if (axios.isAxiosError(error) && error.response?.status === 413) {
    return translateValidation('imageTooLarge');
  }

  return getAdminBadRequestErrorMessage(error, fallback, (message) => {
    const key = getBannerValidationKey(message);
    return key ? translateValidation(key) : undefined;
  });
}
