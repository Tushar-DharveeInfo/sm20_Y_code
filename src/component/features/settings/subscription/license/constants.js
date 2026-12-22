// Shared constants for the license subscription number (SubNo) encode/decode
// logic. Ported from LicenseData.cs / LicenseResponse.cs.

/** Default "License" version stamp used when a subscription profile has no
 *  (or an invalid) decoded value. Mirrors SubscriptionProfileResponseModel's
 *  default property values in LicenseResponse.cs. */
export const LICENSE_DEFAULTS = Object.freeze({
  Scheme: 'S',
  Major: 'A',
  Minor: '1',
});

/** Layout/offsets used when composing and parsing a 20-character
 *  subscription string. See the "Subscription Model 'S' for 2023" comment
 *  block in LicenseData.cs for the full field layout. */
export const SUBNO_LAYOUT = Object.freeze({
  SubLen: 20,
  SeedOffset: 1000,
  MonthOffset: 3,
  YearBase: 2005,
  PosChkStart: 2,
  PosChkEnd: 4,
  PosSeedStart: 15,
  PosSeedEnd: 19,
  PosSMonth: 6,
  PosSDay: 7,
  PosSYear: 8,
  PosEMonth: 9,
  PosEDay: 7, // same column as PosSDay (end day reuses the start day)
  PosEYear: 10,
  PosCountStart: 13,
  PosCountEnd: 14,
});

/** Scramble/unscramble patterns, selected by `PatternID = (Seed + SeedOffset) % 16`. */
export const SUBNO_PATTERNS = Object.freeze([
  'CBMDEGAHIKFJLN',
  'KCEDGJMLFNHIAB',
  'LMJCDEFNGHIKAB',
  'MGCDEIBJKFLNAH',
  'IACEFGLBHJKMND',
  'HNCGBDEFAMIJKL',
  'CLNAJDEFHIGKBM',
  'BCMFDKEGJHILNA',
  'CNGBDKEMFAHJLI',
  'BCFKLEJGHDIMNA',
  'KADCEFBGNHIJLM',
  'JBDACGKHEFILNM',
  'HBECDMJFGALNIK',
  'MLBAGJCINEFDHK',
  'ABCDEFGHIJKLMN',
  'JGAMLNCDBEFIKH',
]);

/** Valid product codes: N(NetZoom), C(Colo), V(VisioStencils), R(ReadOnly). */
export const VALID_PRODUCT_CODES = 'NCVR';

/** Human readable product names keyed by product code. */
export const PRODUCT_NAMES = Object.freeze({
  N: 'NetZoom',
  C: 'NetZoom Colo',
  V: 'NetZoom Visio Stencils',
  R: 'NetZoom ReadOnly',
});

export const VALID_MAJOR_VERSIONS = 'ABC';
export const VALID_MINOR_VERSIONS = '123456789';

/** Valid start/end date bounds enforced by ValidateParams(). Expressed at
 *  midnight UTC to match SubNo's UTC-normalized start/end dates. */
export const DATE_BOUNDS = Object.freeze({
  validStart: new Date(Date.UTC(2023, 0, 1)),
  validStartMax: new Date(Date.UTC(2027, 11, 31)),
  validEnd: new Date(Date.UTC(2031, 11, 31)),
});

/** Error codes/messages used when building the ErrJson-style error payload. */
export const ERROR_CODES = Object.freeze({
  NONE: 0,
  INVALID_SUBSCRIPTION: 10,
  INVALID_PARAM: 20,
  GENERATE_FAILED: 30,
  VALIDATE_FAILED: 40,
});
