// Currencies people commonly use when travelling. decimals = how many digits after the point
// are normally used (yen, won, dong... have none).
export type Currency = { code: string; name: string; decimals: 0 | 2 }

export const CURRENCIES: Currency[] = [
  { code: 'MYR', name: 'Malaysian Ringgit', decimals: 2 },
  { code: 'SGD', name: 'Singapore Dollar', decimals: 2 },
  { code: 'USD', name: 'US Dollar', decimals: 2 },
  { code: 'EUR', name: 'Euro', decimals: 2 },
  { code: 'GBP', name: 'British Pound', decimals: 2 },
  { code: 'JPY', name: 'Japanese Yen', decimals: 0 },
  { code: 'KRW', name: 'South Korean Won', decimals: 0 },
  { code: 'CNY', name: 'Chinese Yuan', decimals: 2 },
  { code: 'HKD', name: 'Hong Kong Dollar', decimals: 2 },
  { code: 'TWD', name: 'Taiwan Dollar', decimals: 2 },
  { code: 'THB', name: 'Thai Baht', decimals: 2 },
  { code: 'IDR', name: 'Indonesian Rupiah', decimals: 0 },
  { code: 'VND', name: 'Vietnamese Dong', decimals: 0 },
  { code: 'PHP', name: 'Philippine Peso', decimals: 2 },
  { code: 'BND', name: 'Brunei Dollar', decimals: 2 },
  { code: 'KHR', name: 'Cambodian Riel', decimals: 0 },
  { code: 'LAK', name: 'Lao Kip', decimals: 0 },
  { code: 'MMK', name: 'Myanmar Kyat', decimals: 0 },
  { code: 'INR', name: 'Indian Rupee', decimals: 2 },
  { code: 'LKR', name: 'Sri Lankan Rupee', decimals: 2 },
  { code: 'NPR', name: 'Nepalese Rupee', decimals: 2 },
  { code: 'PKR', name: 'Pakistani Rupee', decimals: 2 },
  { code: 'BDT', name: 'Bangladeshi Taka', decimals: 2 },
  { code: 'MOP', name: 'Macau Pataca', decimals: 2 },
  { code: 'AUD', name: 'Australian Dollar', decimals: 2 },
  { code: 'NZD', name: 'New Zealand Dollar', decimals: 2 },
  { code: 'CAD', name: 'Canadian Dollar', decimals: 2 },
  { code: 'CHF', name: 'Swiss Franc', decimals: 2 },
  { code: 'SEK', name: 'Swedish Krona', decimals: 2 },
  { code: 'NOK', name: 'Norwegian Krone', decimals: 2 },
  { code: 'DKK', name: 'Danish Krone', decimals: 2 },
  { code: 'PLN', name: 'Polish Zloty', decimals: 2 },
  { code: 'CZK', name: 'Czech Koruna', decimals: 2 },
  { code: 'HUF', name: 'Hungarian Forint', decimals: 2 },
  { code: 'TRY', name: 'Turkish Lira', decimals: 2 },
  { code: 'AED', name: 'UAE Dirham', decimals: 2 },
  { code: 'SAR', name: 'Saudi Riyal', decimals: 2 },
  { code: 'QAR', name: 'Qatari Riyal', decimals: 2 },
  { code: 'ILS', name: 'Israeli Shekel', decimals: 2 },
  { code: 'EGP', name: 'Egyptian Pound', decimals: 2 },
  { code: 'ZAR', name: 'South African Rand', decimals: 2 },
  { code: 'MAD', name: 'Moroccan Dirham', decimals: 2 },
  { code: 'BRL', name: 'Brazilian Real', decimals: 2 },
  { code: 'MXN', name: 'Mexican Peso', decimals: 2 },
  { code: 'ARS', name: 'Argentine Peso', decimals: 2 },
  { code: 'CLP', name: 'Chilean Peso', decimals: 0 },
  { code: 'COP', name: 'Colombian Peso', decimals: 2 },
  { code: 'PEN', name: 'Peruvian Sol', decimals: 2 },
]

const byCode = new Map(CURRENCIES.map((c) => [c.code, c]))
export const currencyInfo = (code: string): Currency =>
  byCode.get(code) ?? { code, name: code, decimals: 2 }
export const DEFAULT_CURRENCY = 'MYR'
