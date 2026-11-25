import { getAdminBadRequestErrorMessage } from '@/lib/adminValidationError';

export type AdminBannerValidationKey =
  | 'imageRequired'
  | 'invalidTitle'
  | 'invalidImageUrl'
  | 'invalidAlt'
  | 'invalidLink'
  | 'invalidBannerSettings'
  | 'invalidStartsAt'
  | 'invalidEndsAt'
  | 'imageSourceConflict'
  | 'imageCannotBeCleared'
  | 'dateRangeInvalid'
  | 'invalidImageFormat';

type ValidationTranslator = (key: AdminBannerValidationKey) => string;

const BANNER_EXACT_ERRORS: Record<string, AdminBannerValidationKey> = {
  'Banner image must be an HTTP(S) URL': 'invalidImageUrl',
  'Banner link must be an HTTP(S) URL or a root-relative path': 'invalidLink',
  'startsAt must be a valid ISO datetime with timezone': 'invalidStartsAt',
  'endsAt must be a valid ISO datetime with timezone': 'invalidEndsAt',
  'endsAt must be later than startsAt': 'dateRangeInvalid',
  'Banner image is required': 'imageRequired',
  'Image file is required': 'imageRequired',
  'Banner image URL cannot be null': 'imageCannotBeCleared',
  'Provide either an image URL or an image file, not both':
    'imageSourceConflict',
  'Only JPEG, PNG, WebP and AVIF images are allowed': 'invalidImageFormat',
};

const getBannerValidationKey = (
  message: string,
): AdminBannerValidationKey | undefined => {
  const exactKey = BANNER_EXACT_ERRORS[message];
  if (exactKey) return exactKey;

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
  return getAdminBadRequestErrorMessage(error, fallback, (message) => {
    const key = getBannerValidationKey(message);
    return key ? translateValidation(key) : undefined;
  });
}
