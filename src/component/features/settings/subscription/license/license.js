// JavaScript port of the license subscription (SubNo) encode/decode engine
// and the thin wrapper functions from LicenseData.cs, plus the request/
// response model shapes from LicenseRequest.cs / LicenseResponse.cs.
//
// Notes on the port:
//  - This only covers the self-contained SubNo logic (pure string/number
//    manipulation). The Dapper/DB-backed scaffolding in the original
//    LicenseData.cs is intentionally dropped; it was unused/commented out.
//  - C# `ref`/`out` parameters don't exist in JS, so every function that
//    used them now returns a plain result object instead (documented per
//    function below).
//  - Shared literals (scheme/major/minor defaults, error codes, patterns,
//    product codes/names, field offsets) live in ./constants.js.

import {
  LICENSE_DEFAULTS,
  SUBNO_LAYOUT,
  SUBNO_PATTERNS,
  VALID_PRODUCT_CODES,
  PRODUCT_NAMES,
  VALID_MAJOR_VERSIONS,
  VALID_MINOR_VERSIONS,
  DATE_BOUNDS,
  ERROR_CODES,
} from './constants.js';

const {
  SubLen,
  SeedOffset,
  MonthOffset,
  YearBase,
  PosChkStart,
  PosChkEnd,
  PosSeedStart,
  PosSeedEnd,
  PosSMonth,
  PosSDay,
  PosSYear,
  PosEMonth,
  PosEDay,
  PosEYear,
  PosCountStart,
  PosCountEnd,
} = SUBNO_LAYOUT;

// ---------------------------------------------------------------------------
// Alpha-numeric <-> integer helpers (skips the letters I and O to avoid
// confusion with 1 and 0, matching AlphaNumtoInt/InttoAlphaNum in the C#).
// ---------------------------------------------------------------------------

/** @returns {number|null} the decoded value, or null if `ch` is not a valid alpha-numeric digit. */
function alphaNumToInt(ch) {
  if (ch >= '0' && ch <= '9') return ch.charCodeAt(0) - '0'.charCodeAt(0);
  if (ch >= 'A' && ch <= 'H') return ch.charCodeAt(0) - 'A'.charCodeAt(0) + 10;
  if (ch >= 'J' && ch <= 'N') return ch.charCodeAt(0) - 'J'.charCodeAt(0) + 18;
  if (ch >= 'P' && ch <= 'Z') return ch.charCodeAt(0) - 'P'.charCodeAt(0) + 23;
  return null;
}

/** @returns {string|null} the encoded alpha-numeric digit, or null if `value` is out of range (0-33). */
function intToAlphaNum(value) {
  if (value < 0 || value > 33) return null;
  if (value <= 9) return String.fromCharCode('0'.charCodeAt(0) + value);
  if (value <= 17) return String.fromCharCode('A'.charCodeAt(0) + value - 10); // A-H
  if (value <= 22) return String.fromCharCode('J'.charCodeAt(0) + value - 18); // J-N
  return String.fromCharCode('P'.charCodeAt(0) + value - 23); // P-Z
}

function toHex(value, digits) {
  return value.toString(16).toUpperCase().padStart(digits, '0');
}

// Normalizes to midnight UTC on the date's UTC calendar day. UTC (rather than
// local time) is used so that the stored start/end instant is always exactly
// midnight and doesn't shift by a day depending on the host machine's
// timezone (e.g. `new Date('2027-12-17')` already parses as UTC midnight;
// reading it back with local getters can roll it back/forward a day).
function dateOnly(d) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/** Sortable date/time string, equivalent to C#'s `DateTime.Now.ToString("s")`. */
function toSortableDateString(d = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
  );
}

function buildErrJson(isErr, errCode, errString) {
  return (
    `[{"IsErr": ${isErr},"TimeStamp":"${toSortableDateString()}",` +
    `"ErrCode":${errCode},"ErrString":"${errString}"}]`
  );
}

// ---------------------------------------------------------------------------
// SubNo: encodes/decodes a 20-character subscription key.
// ---------------------------------------------------------------------------

export class SubNo {
  /** @param {string} [userSubscription] existing subscription string to decode. */
  constructor(userSubscription) {
    this.valid = false;
    this.paramsValid = false;

    this._product = '';
    this._submodelid = LICENSE_DEFAULTS.Scheme;
    this._rackuser = 2;
    this._minor = 1;
    this._seed = 0;
    this._count = 1;
    this._checksum = 0;

    this.start = null;
    this.end = null;
    this.majorVer = LICENSE_DEFAULTS.Major;
    this.minorVer = LICENSE_DEFAULTS.Minor;
    this.productName = '';

    if (userSubscription !== undefined) {
      this.subscription = userSubscription.trim().toUpperCase();
    } else {
      this.subscription = '';
      this.setMajor('A');
      this.count = 1;
      this.rackUser = 2;
      this.checkSum = 0;
    }
  }

  // -- auto-implemented property equivalents --------------------------------

  get rackUser() { return this._rackuser; }
  set rackUser(v) { this._rackuser = v; }

  get byUser() { return this._rackuser === 2; }

  get product() { return this._product; }
  set product(v) { this._product = v; }

  get subModelID() { return this._submodelid; }
  set subModelID(v) { this._submodelid = v; }

  get seed() { return this._seed; }
  set seed(v) { this._seed = v; }

  get checkSum() { return this._checksum; }
  set checkSum(v) { this._checksum = v; }

  get count() { return this._count; }
  set count(v) { this._count = v; }

  /** Effective count: users are counted as-is, racks are stored divided by 5. */
  get getCount() { return this._rackuser === 2 ? this._count : this._count * 5; }

  /** Equivalent to the C# `Major` setter (takes a single version-letter char). */
  setMajor(ch) {
    this._major = ch.charCodeAt(0) - 'A'.charCodeAt(0) + 1;
    this.majorVer = ch;
  }

  /** Equivalent to the C# `Minor` setter (takes the numeric minor value, e.g. 1). */
  setMinor(value) {
    this._minor = value;
    this.minorVer = String.fromCharCode('1'.charCodeAt(0) + (value - 1));
  }

  get patternID() { return (this.seed + SeedOffset) % 16; }
  get logicID() { return (this.seed + SeedOffset) % 3; }

  // -- date field encode/decode (all in terms of UTC calendar components, so
  // encode/decode round-trips are immune to the host machine's timezone) ----

  startMonth() { return intToAlphaNum(this.start.getUTCMonth() + 1 + MonthOffset) ?? '4'; }
  startDay() { return intToAlphaNum(this.start.getUTCDate()) ?? '1'; }
  startYear() { return intToAlphaNum(this.start.getUTCFullYear() - YearBase) ?? '1'; }
  endMonth() { return intToAlphaNum(this.end.getUTCMonth() + 1 + MonthOffset) ?? '4'; }
  endYear() { return intToAlphaNum(this.end.getUTCFullYear() - YearBase) ?? '1'; }

  /** @returns {Date|null} midnight UTC on the decoded date. */
  static getStartDate(sub) {
    const month = alphaNumToInt(sub[PosSMonth]);
    if (month === null) return null;
    const day = alphaNumToInt(sub[PosSDay]);
    if (day === null) return null;
    const year = alphaNumToInt(sub[PosSYear]);
    if (year === null) return null;
    return new Date(Date.UTC(year + YearBase, month - MonthOffset - 1, day));
  }

  /** @returns {Date|null} midnight UTC on the decoded date. */
  static getEndDate(sub) {
    const month = alphaNumToInt(sub[PosEMonth]);
    if (month === null) return null;
    const day = alphaNumToInt(sub[PosEDay]);
    if (day === null) return null;
    const year = alphaNumToInt(sub[PosEYear]);
    if (year === null) return null;
    return new Date(Date.UTC(year + YearBase, month - MonthOffset - 1, day));
  }

  // -- scramble/mix helpers ---------------------------------------------------

  static scramble(patternID, orig) {
    const pattern = SUBNO_PATTERNS[patternID];
    const chars = orig.split('');
    for (let i = 5; i < 19; i += 1) {
      const srcIndex = pattern.charCodeAt(i - 5) - 'A'.charCodeAt(0);
      chars[i] = orig[srcIndex + 5];
    }
    return chars.join('');
  }

  static unscramble(patternID, orig) {
    const pattern = SUBNO_PATTERNS[patternID];
    const chars = orig.split('');
    for (let i = 5; i < 19; i += 1) {
      const srcIndex = pattern.charCodeAt(i - 5) - 'A'.charCodeAt(0);
      chars[srcIndex + 5] = orig[i];
    }
    return chars.join('');
  }

  static addChecksum(origString, chkSum) {
    return origString.slice(0, PosChkStart) + toHex(chkSum % 4096, 3) + origString.slice(PosChkEnd + 1);
  }

  static mixIt(orig) {
    const chars = orig.split('');
    chars[0] = orig[0];
    chars[1] = orig[4];
    chars[2] = orig[5];
    chars[3] = orig[1];
    chars[9] = orig[2];
    chars[15] = orig[3];
    chars[18] = orig[19];
    chars[19] = orig[18];
    for (let i = 4; i < 9; i += 1) chars[i] = orig[i + 2];
    for (let i = 10; i < 15; i += 1) chars[i] = orig[i + 1];
    for (let i = 16; i < 18; i += 1) chars[i] = orig[i];
    return chars.join('');
  }

  static unMix(orig) {
    const chars = orig.split('');
    chars[0] = orig[0];
    chars[1] = orig[3];
    chars[2] = orig[9];
    chars[3] = orig[15];
    chars[4] = orig[1];
    chars[5] = orig[2];
    chars[18] = orig[19];
    chars[19] = orig[18];
    for (let i = 4; i < 9; i += 1) chars[i + 2] = orig[i];
    for (let i = 10; i < 15; i += 1) chars[i + 1] = orig[i];
    for (let i = 16; i < 18; i += 1) chars[i] = orig[i];
    return chars.join('');
  }

  // -- parameter assignment/validation ---------------------------------------

  /**
   * Equivalent to SetParams(...). Dates may be Date instances or anything
   * `new Date()` accepts.
   * @returns {boolean} true if the resulting parameters are valid.
   */
  setParams(subProduct, subScheme, subSeed, subMajor, subMinor, startDate, endDate, byUser, count) {
    this.start = dateOnly(new Date(startDate));
    this.end = dateOnly(new Date(endDate));

    this.product = subProduct.toUpperCase();
    this.seed = subSeed % 1000000;
    this.setMajor(subMajor.toUpperCase());
    this.setMinor(subMinor);
    this.subModelID = subScheme.toUpperCase();

    if (byUser) {
      this.rackUser = 2;
      this._count = count;
    } else {
      this.rackUser = 1;
      this._count = Math.trunc(count / 5);
      if (count % 5 !== 0) {
        return { paramsValid: false, errorParam: 7, error: 'Invalid Rack Count' };
      }
    }

    return this.validateParams();
  }

  /** @returns {{paramsValid: boolean, errorParam: number, error: string}} */
  validateParams() {
    let errorParam = -1;
    let error = '';
    let checkParams = true;

    try {
      if (VALID_PRODUCT_CODES.indexOf(this.product) === -1) {
        checkParams = false;
        errorParam = 0;
        error = 'Invalid Product Code';
      } else if (this.subModelID !== 'S') {
        checkParams = false;
        errorParam = 1;
        error = 'Invalid Subscription Model';
      } else if (
        !(this.rackUser === 1 || this.rackUser === 2)
        || (this.product === 'V' && this.rackUser === 1)
        || (this.product === 'R' && this.rackUser === 1)
        || (this.product === 'C' && this.rackUser === 1)
      ) {
        checkParams = false;
        errorParam = 2;
        error = 'Invalid Usage parameter';
      } else if (
        this.start < DATE_BOUNDS.validStart
        || this.start > DATE_BOUNDS.validStartMax
        || this.start > this.end
      ) {
        checkParams = false;
        errorParam = 3;
        error = 'Invalid Start Date';
      } else if (this.end > DATE_BOUNDS.validEnd) {
        checkParams = false;
        errorParam = 4;
        error = 'Invalid End Date';
      } else if (VALID_MAJOR_VERSIONS.indexOf(this.majorVer) === -1) {
        checkParams = false;
        errorParam = 5;
        error = 'Invalid Major verson number';
      } else if (VALID_MINOR_VERSIONS.indexOf(this.minorVer) === -1) {
        checkParams = false;
        errorParam = 6;
        error = 'Invalid Minor verson number';
      } else if (
        (this.rackUser === 2 && (this.count < 1 || this.count > 100))
        || (this.product === 'V' && this.count !== 1)
        || (this.product === 'V' && this.rackUser === 1)
      ) {
        checkParams = false;
        errorParam = 7;
        error = 'Invalid User Count';
      } else if (this.rackUser === 1 && (this.count < 1 || this.count > 200)) {
        checkParams = false;
        errorParam = 7;
        error = 'Invalid Rack Count';
      } else if (this.seed < 0 || this.seed > 999999) {
        checkParams = false;
        errorParam = 8;
        error = 'Invalid Subscription Seed';
      }
    } catch (ex) {
      checkParams = false;
      errorParam = -2;
      error = `Exception:${ex.message}`;
    }

    this.paramsValid = checkParams;
    return { paramsValid: checkParams, errorParam, error };
  }

  // -- generation -------------------------------------------------------------

  compose() {
    this.checkSum = 0;
    let s = '';
    s += this.product; // 0
    s += this.subModelID; // 1
    s += toHex(this.checkSum, 3); // 2-4 (placeholder, filled in by addChecksum)
    s += String(this._rackuser); // 5
    s += this.startMonth(); // 6
    s += this.startDay(); // 7
    s += this.startYear(); // 8
    s += this.endMonth(); // 9
    s += this.endYear(); // 10
    s += this.majorVer; // 11
    s += this.minorVer; // 12
    s += toHex(this.count, 2); // 13-14
    s += toHex(this.seed + SeedOffset, 5); // 15-19
    return s;
  }

  computeChecksum(tempSub) {
    let chkSum = 0;
    const logicID = this.logicID;

    const indices = [...Array(PosChkStart).keys()].concat(
      [...Array(SubLen - (PosChkEnd + 1)).keys()].map((i) => i + PosChkEnd + 1),
    );

    if (logicID === 0) {
      for (const i of indices) {
        const temp = alphaNumToInt(tempSub[i]) ?? 0;
        // NOTE: faithfully reproduces the original C# quirk where the computed
        // power (`tDouble = Math.Pow(temp, i % 5)`) is immediately overwritten
        // before use, so only `23 + temp` ends up contributing to the sum.
        const tDouble = 23 + temp;
        chkSum += tDouble;
      }
    } else if (logicID === 1) {
      for (const i of indices) {
        const temp = alphaNumToInt(tempSub[i]) ?? 0;
        const tDouble = temp ** (i % 4);
        chkSum += tDouble + temp * 11 + i;
      }
    } else {
      for (const i of indices) {
        const temp = alphaNumToInt(tempSub[i]) ?? 0;
        const tDouble = temp ** (i % 3);
        chkSum += tDouble + i * 13 * temp;
      }
    }

    return Math.trunc(chkSum) % 4096;
  }

  /** @returns {{valid: boolean, sub: string, errorParam: number, error: string}} */
  generateSubscription() {
    this.valid = false;
    this.paramsValid = false;
    this.subscription = '';

    const { paramsValid, errorParam, error } = this.validateParams();
    if (paramsValid) {
      const orig = this.compose();
      if (orig.length === SubLen) {
        this.checkSum = this.computeChecksum(orig);
        const scrambled = SubNo.scramble(this.patternID, orig);
        const withChecksum = SubNo.addChecksum(scrambled, this.checkSum);
        this.subscription = SubNo.mixIt(withChecksum);
        this.valid = true;
      }
    }
    return { valid: this.valid, sub: this.subscription, errorParam, error };
  }

  // -- validation ---------------------------------------------------------

  /** @returns {{valid: boolean, invalidParam: number, error: string}} */
  validateSubscription() {
    this.valid = false;
    if (this.subscription.length !== SubLen) {
      return { valid: false, invalidParam: -2, error: 'Invalid subscription' };
    }

    if (!this.deconstruct()) {
      return { valid: false, invalidParam: -2, error: 'Invalid subscription' };
    }

    const { paramsValid, errorParam, error } = this.validateParams();
    if (paramsValid) {
      this.productName = SubNo.getProductName(this.product);
      this.valid = true;
    }
    return { valid: this.valid, invalidParam: errorParam, error };
  }

  /** @returns {boolean} true if the subscription string was successfully decoded. */
  deconstruct() {
    try {
      const unMixString = SubNo.unMix(this.subscription);

      const patternHex = unMixString[19];
      if (!/^[0-9A-F]$/.test(patternHex)) return false;
      const pattern = parseInt(patternHex, 16);

      const unstring = SubNo.unscramble(pattern, unMixString);

      const seedHex = unstring.substring(PosSeedStart, PosSeedEnd + 1);
      if (!/^[0-9A-F]+$/.test(seedHex)) return false;
      this.seed = parseInt(seedHex, 16) - SeedOffset;

      const testChkSum = this.computeChecksum(unstring);
      const chkHex = unstring.substring(PosChkStart, PosChkEnd + 1);
      const subChecksum = parseInt(chkHex, 16);
      if (testChkSum !== subChecksum) return false;

      this.checkSum = subChecksum;
      this.product = unstring[0];
      this._submodelid = unstring[1];
      this._rackuser = unstring.charCodeAt(5) - '0'.charCodeAt(0);
      this.setMajor(unstring[11]);
      this.setMinor(unstring.charCodeAt(12) - '1'.charCodeAt(0) + 1);

      const start = SubNo.getStartDate(unstring);
      if (!start) return false;
      this.start = start;

      const end = SubNo.getEndDate(unstring);
      if (!end) return false;
      this.end = end;

      const countHex = unstring.substring(PosCountStart, PosCountEnd + 1);
      this._count = parseInt(countHex, 16);

      return true;
    } catch {
      return false;
    }
  }

  static getProductName(productCode) {
    return PRODUCT_NAMES[productCode] ?? 'Invalid';
  }

  /** @returns {{same: boolean, paramIndex: number, error: string}} */
  compareSubNo(previousSub) {
    const checks = [
      [this.product !== previousSub.product, 'Different Product'],
      [this.subModelID !== previousSub.subModelID, 'Different Sub Model'],
      [this.rackUser !== previousSub.rackUser, 'Different Usage'],
      [this.start?.getTime() !== previousSub.start?.getTime(), 'Different Start Date'],
      [this.end?.getTime() !== previousSub.end?.getTime(), 'Different End Date'],
      [this.majorVer !== previousSub.majorVer, 'Different Major'],
      [this.minorVer !== previousSub.minorVer, 'Different Minor'],
      [this.count !== previousSub.count, 'Different Count'],
      [this.seed !== previousSub.seed, 'Different Seed'],
      [this.checkSum !== previousSub.checkSum, 'Different Checksum'],
      [this.subscription !== previousSub.subscription, 'Different Subscription'],
    ];

    for (let i = 0; i < checks.length; i += 1) {
      const [isDifferent, message] = checks[i];
      if (isDifferent) return { same: false, paramIndex: i, error: message };
    }
    return { same: true, paramIndex: -1, error: '' };
  }
}

// ---------------------------------------------------------------------------
// Request/response model shapes (plain-object equivalents of
// LicenseRequest.cs / LicenseResponse.cs).
// ---------------------------------------------------------------------------

/** @typedef {{subscription: string}} LicenseValidateSubscriptionRequest */
/** @typedef {{product: string, byUser: boolean, count: number, dateStart: Date, dateEnd: Date}} LicenseCreateSubscriptionRequest */

/** @returns {object} a SubscriptionProfileResponseModel-shaped object with LICENSE_DEFAULTS applied. */
function createEmptyProfile() {
  return {
    valid: false,
    product: '',
    productName: '',
    byUser: false,
    count: 0,
    subscription: '',
    dateStart: null,
    dateEnd: null,
    uniqueSNo: '',
    scheme: LICENSE_DEFAULTS.Scheme,
    major: LICENSE_DEFAULTS.Major,
    minor: LICENSE_DEFAULTS.Minor,
  };
}

function formatSubscription(sub) {
  return sub.replace(/^(\w{4})(\w{4})(\w{4})(\w{4})(\w{4})$/, '$1-$2-$3-$4-$5');
}

/**
 * Equivalent to LicenseData.CreateSubscription(model, SubModel, Major, Minor), minus the
 * Dapper/DB plumbing.
 * @param {LicenseCreateSubscriptionRequest} model
 * @param {string} subModel e.g. "S"
 * @param {string} major e.g. "A"
 * @param {number} minor e.g. 1
 * @returns {{data: object, errJson: string}}
 */
function createSubscription(model, subModel, major, minor) {
  const now = new Date();
  const seed = (now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()) % 1000000;
  return createSubscriptionWithSeed(model, subModel, major, minor, seed);
}

/**
 * Same as createSubscription(...), but takes an explicit seed instead of
 * deriving one from the current time. Used by NewSubscriptions() to generate
 * multiple subscriptions in a single call, where a time-based seed would be
 * identical across iterations.
 */
function createSubscriptionWithSeed(model, subModel, major, minor, seed) {
  let errJson = buildErrJson(0, ERROR_CODES.NONE, 'No Error');
  const result = createEmptyProfile();

  // Visio Stencils (V) subscriptions are per-seat: each one is always a
  // single-user subscription, regardless of what count the caller requested.
  const isVisioStencils = model.product.toUpperCase() === 'V';
  const count = isVisioStencils ? 1 : model.count;

  const createSNo = new SubNo();
  const setParamsResult = createSNo.setParams(
    model.product,
    subModel[0],
    seed,
    major[0],
    minor,
    model.dateStart,
    model.dateEnd,
    isVisioStencils ? true : model.byUser,
    count,
  );

  if (!setParamsResult.paramsValid) {
    errJson = buildErrJson(1, ERROR_CODES.INVALID_PARAM, `Error in param:${setParamsResult.errorParam} ${setParamsResult.error}`);
    return { data: result, errJson };
  }

  const generated = createSNo.generateSubscription();
  if (!generated.valid) {
    errJson = buildErrJson(1, ERROR_CODES.GENERATE_FAILED, `Error generating subscription:${generated.errorParam} ${generated.error}`);
    return { data: result, errJson };
  }

  const valSub = new SubNo(createSNo.subscription);
  const validation = valSub.validateSubscription();
  if (!validation.valid) {
    errJson = buildErrJson(1, ERROR_CODES.VALIDATE_FAILED, `Error validating subscription in param:${validation.invalidParam} ${validation.error}`);
    return { data: result, errJson };
  }

  result.valid = true;
  result.product = valSub.product;
  result.productName = valSub.productName;
  result.subscription = formatSubscription(valSub.subscription);
  result.byUser = valSub.byUser;
  result.count = valSub.getCount;
  result.minor = valSub.minorVer;
  result.major = valSub.majorVer;
  result.dateEnd = valSub.end;
  result.dateStart = valSub.start;
  result.scheme = valSub.subModelID;
  result.uniqueSNo = String(valSub.seed);

  return { data: result, errJson };
}

const SHORT_MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Formats a UTC-midnight Date as e.g. "11 Jan 2026". */
function formatDateDisplay(date) {
  if (!date) return '';
  return `${date.getUTCDate()} ${SHORT_MONTH_NAMES[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** @typedef {{subscription: string, Product: string, UserCount?: number, RackCount?: number, StartDateFormatted: string, EndDateFormatted: string}} ISubscriptions */

/**
 * Generates one or more subscriptions from a single request.
 *
 * For most products this generates exactly one subscription for the full
 * `model.count`. For "NetZoom Visio Stencils" (product code "V"),
 * subscriptions are per-seat: `model.count` individual subscriptions are
 * generated instead, each one a separate single-user subscription (count
 * forced to 1) with its own seed.
 *
 * @param {LicenseCreateSubscriptionRequest} model
 * @param {string} subModel e.g. "S"
 * @param {string} major e.g. "A"
 * @param {number} minor e.g. 1
 * @returns {ISubscriptions[]}
 */
function NewSubscriptions(model, subModel, major, minor) {
  const isVisioStencils = model.product.toUpperCase() === 'V';
  const subscriptionCount = isVisioStencils ? model.count : 1;

  const now = new Date();
  const baseSeed = (now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()) % 1000000;

  const subscriptions = [];
  for (let i = 0; i < subscriptionCount; i += 1) {
    const seed = (baseSeed + i) % 1000000;
    const { data } = createSubscriptionWithSeed(model, subModel, major, minor, seed);
    if (!data.valid) continue;

    subscriptions.push({
      subscription: data.subscription,
      Product: data.productName,
      UserCount: data.byUser ? data.count : undefined,
      RackCount: data.byUser ? undefined : data.count,
      StartDateFormatted: formatDateDisplay(data.dateStart),
      EndDateFormatted: formatDateDisplay(data.dateEnd),
    });
  }

  return subscriptions;
}

/**
 * Equivalent to LicenseData.ValidateSubscription(model), minus the Dapper/DB plumbing.
 * @param {LicenseValidateSubscriptionRequest} model
 * @returns {{data: object, errJson: string}}
 */
export function validateSubscription(model) {
  const origString = model.subscription.trim().toUpperCase().replace(/-/g, '');
  const validSNo = new SubNo(origString);
  const { valid, invalidParam, error } = validSNo.validateSubscription();

  const result = createEmptyProfile();
  let errJson;

  if (valid) {
    errJson = buildErrJson(0, ERROR_CODES.NONE, 'No Error');
    result.valid = true;
    result.product = validSNo.product;
    result.productName = validSNo.productName;
    result.minor = validSNo.minorVer;
    result.major = validSNo.majorVer;
    result.subscription = formatSubscription(validSNo.subscription);
    result.dateStart = validSNo.start;
    result.dateEnd = validSNo.end;
    result.uniqueSNo = String(validSNo.seed);
    result.count = validSNo.getCount;
    result.byUser = validSNo.byUser;
    result.scheme = validSNo.subModelID;
  } else {
    errJson = buildErrJson(1, ERROR_CODES.INVALID_SUBSCRIPTION, `Invalid subscription: ${error}`);
    result.valid = false;
    result.subscription = model.subscription;
  }

  return { data: result, errJson };
}

export { createSubscription, NewSubscriptions }
