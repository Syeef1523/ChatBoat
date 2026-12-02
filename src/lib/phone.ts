export interface CountryCodeOption {
  code: string;
  name: string;
  short: string;
  example: string;
  isUnknown?: boolean;
}

export const UNKNOWN_COUNTRY_CODE = '+888';
export const OWNER_USER_ID = '01010011';
export const OWNER_PHONE_FORMATTED = '+888 000 000';
export const OWNER_PHONE_NORMALIZED = '+888000000';

export const COUNTRY_CODES: CountryCodeOption[] = [
  { code: '+888', name: 'Unknown Country', short: 'UNK', example: '123 456', isUnknown: true },
  { code: '+880', name: 'Bangladesh', short: 'BD', example: '1712 345678' },
  { code: '+1', name: 'United States / Canada', short: 'US/CA', example: '555 019 2834' },
  { code: '+44', name: 'United Kingdom', short: 'UK', example: '7700 900123' },
  { code: '+91', name: 'India', short: 'IN', example: '98765 43210' },
  { code: '+92', name: 'Pakistan', short: 'PK', example: '300 1234567' },
  { code: '+966', name: 'Saudi Arabia', short: 'SA', example: '50 123 4567' },
  { code: '+971', name: 'United Arab Emirates', short: 'AE', example: '50 123 4567' },
  { code: '+60', name: 'Malaysia', short: 'MY', example: '12 345 6789' },
  { code: '+65', name: 'Singapore', short: 'SG', example: '8123 4567' },
  { code: '+61', name: 'Australia', short: 'AU', example: '412 345 678' },
  { code: '+49', name: 'Germany', short: 'DE', example: '1512 3456789' },
  { code: '+33', name: 'France', short: 'FR', example: '6 12 34 56 78' },
  { code: '+62', name: 'Indonesia', short: 'ID', example: '812 3456 7890' },
  { code: '+90', name: 'Turkey', short: 'TR', example: '532 123 4567' },
  { code: '+81', name: 'Japan', short: 'JP', example: '90 1234 5678' },
  { code: '+82', name: 'South Korea', short: 'KR', example: '10 1234 5678' },
  { code: '+39', name: 'Italy', short: 'IT', example: '312 345 6789' },
  { code: '+34', name: 'Spain', short: 'ES', example: '612 34 56 78' },
  { code: '+55', name: 'Brazil', short: 'BR', example: '11 91234 5678' },
  { code: '+7', name: 'Russia', short: 'RU', example: '912 345 6789' },
];

export function formatUnknownLocalDigits(digits: string): string {
  return digits.replace(/(\d{3})(?=\d)/g, '$1 ').trim();
}

export type ParsedPhoneResult =
  | {
      ok: true;
      countryCode: string;
      localDigits: string;
      normalized: string;
      formatted: string;
      isUnknownCountry: boolean;
    }
  | {
      ok: false;
      error: string;
    };

export function parsePhoneInput(rawCountryCode: string, rawLocalNumber: string): ParsedPhoneResult {
  const countryCode = String(rawCountryCode || '').trim();
  if (!/^\+\d{1,4}$/.test(countryCode)) {
    return { ok: false, error: 'Please select a valid country code.' };
  }

  let localDigits = String(rawLocalNumber || '').replace(/\D/g, '');
  const codeDigits = countryCode.slice(1);
  // If user pasted full number including country code into the local box
  if (String(rawLocalNumber || '').trim().startsWith('+') && localDigits.startsWith(codeDigits)) {
    localDigits = localDigits.slice(codeDigits.length);
  }

  const isUnknownCountry = countryCode === UNKNOWN_COUNTRY_CODE;
  if (isUnknownCountry) {
    if (localDigits.length < 6 || localDigits.length > 10) {
      return {
        ok: false,
        error: 'Unknown Country (+888) number must be 6–10 digits (example: +888 123 456).',
      };
    }
    const formatted = `${UNKNOWN_COUNTRY_CODE} ${formatUnknownLocalDigits(localDigits)}`;
    return {
      ok: true,
      countryCode,
      localDigits,
      normalized: `${countryCode}${localDigits}`,
      formatted,
      isUnknownCountry: true,
    };
  }

  if (localDigits.length < 5 || localDigits.length > 14) {
    return {
      ok: false,
      error: 'Please enter a valid phone number (5–14 digits after the country code).',
    };
  }

  return {
    ok: true,
    countryCode,
    localDigits,
    normalized: `${countryCode}${localDigits}`,
    formatted: `${countryCode} ${localDigits}`,
    isUnknownCountry: false,
  };
}

export function extractPhoneCandidatesForLogin(rawIdentifier: string): string[] {
  const trimmed = String(rawIdentifier || '').trim();
  if (!trimmed || trimmed.includes('@')) return [];
  const compact = trimmed.replace(/[\s\-().]/g, '');
  if (/^\+\d{7,16}$/.test(compact)) {
    return [compact];
  }
  if (/^\d{8,16}$/.test(compact)) {
    return [`+${compact}`];
  }
  return [];
}

export function splitStoredPhone(
  phoneNumber?: string,
  phoneCountryCode?: string
): { countryCode: string; localNumber: string } {
  const raw = String(phoneNumber || '').trim();
  const knownCode = String(phoneCountryCode || '').trim();
  if (knownCode && raw.startsWith(knownCode)) {
    return {
      countryCode: knownCode,
      localNumber: raw.slice(knownCode.length).trim(),
    };
  }
  if (raw.startsWith('+')) {
    const sorted = [...COUNTRY_CODES].sort((a, b) => b.code.length - a.code.length);
    const digitsOnly = `+${raw.slice(1).replace(/\D/g, '')}`;
    const match = sorted.find((c) => digitsOnly.startsWith(c.code));
    if (match) {
      const rest = digitsOnly.slice(match.code.length);
      return {
        countryCode: match.code,
        localNumber: match.code === UNKNOWN_COUNTRY_CODE ? formatUnknownLocalDigits(rest) : rest,
      };
    }
  }
  return { countryCode: '+880', localNumber: '' };
}
