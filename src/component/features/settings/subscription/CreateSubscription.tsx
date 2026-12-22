import { useEffect, useRef, useState } from 'react';
import './CreateSubscription.css';
import  {NewSubscriptions, validateSubscription } from  './license/license.js';  
import { ComboBoxControl, DateControl, EditTextControl, YesNoControl, type IOptionItem } from '@n20a/libform';

const PRODUCT_OPTIONS: IOptionItem[] = [
  { label: 'NetZoom (N)', value: 'N' },
  { label: 'NetZoom Colo (C)', value: 'C' },
  { label: 'NetZoom Visio Stencils (V)', value: 'V' },
  { label: 'NetZoom ReadOnly (R)', value: 'R' },
];

const MAJOR_OPTIONS: IOptionItem[] = [
  { label: 'A', value: 'A' },
  { label: 'B', value: 'B' },
  { label: 'C', value: 'C' },
];

const MINOR_OPTIONS: IOptionItem[] = Array.from({ length: 9 }, (_, i) => ({
  label: String(i + 1),
  value: String(i + 1),
}));

// yyyy-mm-dd, matching the ISO value DateControl expects. Reads UTC
// components since license.js now always returns start/end dates normalized
// to midnight UTC (see dateOnly() in license.js).
function toIsoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

// Parses a date string into a UTC-midnight Date, matching license.js's
// UTC-normalized start/end dates. DateControl's onChange emits its display
// format (MM/DD/YYYY for the "us" format used here), while the initial form
// state below uses ISO (YYYY-MM-DD), so both are accepted.
// `new Date(isoString)` is avoided here only because it can't parse the
// MM/DD/YYYY format; both branches build the Date via `Date.UTC` instead so
// midnight is always UTC midnight, independent of the host timezone.
function parseDateInputValue(value: string): Date | null {
  const isoMatch = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    const [, year, month, day] = isoMatch;
    return new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  }

  const usMatch = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (usMatch) {
    const [, month, day, year] = usMatch;
    return new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  }

  return null;
}

// Shape of the `data` object returned by validateSubscription
// (see createEmptyProfile() in ../libmiscfn/license/license.js).
interface ISubscriptionProfile {
  valid: boolean;
  product: string;
  productName: string;
  byUser: boolean;
  count: number;
  subscription: string;
  dateStart: Date | null;
  dateEnd: Date | null;
  uniqueSNo: string;
  scheme: string;
  major: string;
  minor: string;
}

// Shape of each entry returned by NewSubscriptions() (see ../libmiscfn/license/license.js).
interface ISubscriptions {
  subscription: string;
  Product: string;
  UserCount?: number;
  RackCount?: number;
  StartDateFormatted: string;
  EndDateFormatted: string;
}

interface ICreateSubscriptionFormState {
  product: string;
  byUser: boolean;
  count: string;
  dateStart: string;
  dateEnd: string;
  major: string;
  minor: string;
}

function defaultFormState(): ICreateSubscriptionFormState {
  const today = new Date();
  const nextYear = new Date(Date.UTC(today.getUTCFullYear() + 1, today.getUTCMonth(), today.getUTCDate()));
  return {
    product: 'N',
    byUser: true,
    count: '10',
    dateStart: toIsoDate(today),
    dateEnd: toIsoDate(nextYear),
    major: 'A',
    minor: '1',
  };
}

function CreateSubscription() {
  const [showPopup, setShowPopup] = useState(false);
  const [formState, setFormState] = useState<ICreateSubscriptionFormState>(defaultFormState);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createInfo, setCreateInfo] = useState<string | null>(null);
  const [generatedSubscriptions, setGeneratedSubscriptions] = useState<ISubscriptions[] | null>(null);
  const [validateResult, setValidateResult] = useState<ISubscriptionProfile | null>(null);
  const [validateErrJson, setValidateErrJson] = useState<string | null>(null);

  const [showValidatePopup, setShowValidatePopup] = useState(false);
  const [validateInput, setValidateInput] = useState('');
  const [validateInputError, setValidateInputError] = useState<string | null>(null);

  const generatedSubscriptionsRef = useRef<HTMLDivElement | null>(null);
  const validateResultRef = useRef<HTMLDivElement | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (generatedSubscriptions) {
      generatedSubscriptionsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [generatedSubscriptions]);

  useEffect(() => {
    if (validateResult) {
      scrollBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [validateResult]);

  const updateForm = <K extends keyof ICreateSubscriptionFormState>(key: K, value: ICreateSubscriptionFormState[K]) => {
    setFormState((previous) => ({ ...previous, [key]: value }));
  };

  const handleOverlayClick = (event: React.MouseEvent) => {
    if (event.target === event.currentTarget) {
      setShowPopup(false);
    }
  };

  const handleValidateOverlayClick = (event: React.MouseEvent) => {
    if (event.target === event.currentTarget) {
      setShowValidatePopup(false);
    }
  };

  const handleGenerate = () => {
    setCreateError(null);

    const count = Number(formState.count);
    if (!Number.isFinite(count)) {
      setCreateError('Count must be a number.');
      return;
    }

    const dateStart = parseDateInputValue(formState.dateStart);
    const dateEnd = parseDateInputValue(formState.dateEnd);
    if (!dateStart || !dateEnd) {
      setCreateError('Start Date and End Date must be valid dates.');
      return;
    }

    // The subscription string only has one slot for a day-of-month (shared by
    // the start and end date — see PosEDay in constants.js), so the encoded
    // End Date always takes on the Start Date's day. Warn instead of letting
    // the mismatch look like a validation bug.
    if (dateStart.getDate() !== dateEnd.getDate()) {
      setCreateInfo(
        `This license format stores a single day-of-month shared by both dates, so the End Date's ` +
        `day will be stored as ${dateStart.getDate()} (the Start Date's day) instead of ${dateEnd.getDate()}.`
      );
    } else {
      setCreateInfo(null);
    }

    const generated = NewSubscriptions(
      {
        product: formState.product,
        byUser: formState.byUser,
        count,
        dateStart,
        dateEnd,
      },
      'S',
      formState.major,
      Number(formState.minor)
    ) as ISubscriptions[];

    if (generated.length === 0) {
      setCreateError('No subscriptions could be generated with these parameters.');
      return;
    }

    setGeneratedSubscriptions(generated);
    setShowPopup(false);

    const validated = validateSubscription({ subscription: generated[0].subscription }) as {
      data: ISubscriptionProfile;
      errJson: string;
    };
    setValidateResult(validated.data);
    setValidateErrJson(validated.errJson);
  };

  const handleValidateManual = () => {
    setValidateInputError(null);

    const trimmed = validateInput.trim();
    if (!trimmed) {
      setValidateInputError('Enter a subscription string.');
      return;
    }

    const validated = validateSubscription({ subscription: trimmed }) as {
      data: ISubscriptionProfile;
      errJson: string;
    };

    setValidateResult(validated.data);
    setValidateErrJson(validated.errJson);
    setShowValidatePopup(false);
  };

  return (
    <div className="bg-gray-50 p-4 rounded-lg border transition-all duration-300 subscription-root">
      <div className="subscription-sticky-header">
        <div style={{ display: 'flex', justifyContent: 'center', gap: '0.5rem' }}>
          <button
            type="button"
            className="subscription-btn subscription-btn-primary"
            onClick={() => {
              setCreateError(null);
              setCreateInfo(null);
              setShowPopup(true);
            }}
          >
            <span className="subscription-btn-icon">🔑</span>
            <span>Create Subscription</span>
          </button>

          <button
            type="button"
            className="subscription-btn subscription-btn-secondary"
            onClick={() => {
              setValidateInputError(null);
              setValidateInput(generatedSubscriptions?.[0]?.subscription ?? '');
              setShowValidatePopup(true);
            }}
          >
            <span className="subscription-btn-icon">✅</span>
            <span>Validate a Subscription</span>
          </button>
        </div>
      </div>

      {showValidatePopup && (
        <div className="subscription-overlay" onClick={handleValidateOverlayClick}>
          <div className="subscription-popup">
            <div className="subscription-popup-header">
              <h3>Validate a Subscription</h3>
              <button className="subscription-close-button" onClick={() => setShowValidatePopup(false)}>✕</button>
            </div>
            <div className="subscription-popup-content">
              <EditTextControl
                id="validate-subscription-input"
                name="subscription"
                label="Subscription String"
                placeholder="e.g. N07S-E22A-MCFN-10AD-0F67"
                value={validateInput}
                onChange={(value) => setValidateInput(value)}
              />

              {validateInputError && <div className="subscription-error">{validateInputError}</div>}

              <div className="subscription-popup-actions">
                <button
                  type="button"
                  className="subscription-btn subscription-btn-cancel"
                  onClick={() => setShowValidatePopup(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="subscription-btn subscription-btn-secondary"
                  onClick={handleValidateManual}
                >
                  Validate
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showPopup && (
        <div className="subscription-overlay" onClick={handleOverlayClick}>
          <div className="subscription-popup">
            <div className="subscription-popup-header">
              <h3>Create Subscription</h3>
              <div className="subscription-popup-header-actions">
                <button
                  type="button"
                  className="subscription-btn subscription-btn-primary"
                  onClick={handleGenerate}
                >
                  Create
                </button>
                <button className="subscription-close-button" onClick={() => setShowPopup(false)}>✕</button>
              </div>
            </div>
            <div className="subscription-popup-content">
              <ComboBoxControl
                id="sub-product"
                name="product"
                label="Product"
                value={formState.product}
                options={PRODUCT_OPTIONS}
                onChange={(value) => updateForm('product', value === null ? 'N' : String(value))}
              />

              <YesNoControl
                id="sub-byuser"
                name="byUser"
                label="Licensed By User (vs. Rack)"
                value={formState.byUser}
                onChange={(value) => updateForm('byUser', value)}
              />

              <EditTextControl
                id="sub-count"
                name="count"
                label={formState.byUser ? 'User Count (1-100)' : 'Rack Count (multiples of 5, 1-200)'}
                value={formState.count}
                inputMode="numeric"
                onChange={(value) => updateForm('count', value)}
              />

              <DateControl
                id="sub-datestart"
                name="dateStart"
                label="Start Date"
                value={formState.dateStart}
                onChange={(value) => updateForm('dateStart', value)}
              />

              <DateControl
                id="sub-dateend"
                name="dateEnd"
                label="End Date"
                value={formState.dateEnd}
                onChange={(value) => updateForm('dateEnd', value)}
              />

              <ComboBoxControl
                id="sub-major"
                name="major"
                label="Major Version"
                value={formState.major}
                options={MAJOR_OPTIONS}
                onChange={(value) => updateForm('major', value === null ? 'A' : String(value))}
              />

              <ComboBoxControl
                id="sub-minor"
                name="minor"
                label="Minor Version"
                value={formState.minor}
                options={MINOR_OPTIONS}
                onChange={(value) => updateForm('minor', value === null ? '1' : String(value))}
              />

              {createError && <div className="subscription-error">{createError}</div>}
              {createInfo && <div className="subscription-info">{createInfo}</div>}
            </div>
          </div>
        </div>
      )}

      {validateResult && (
        <div className="mt-4 subscription-scroll-body" ref={scrollBodyRef}>
          <div>
            <p className="mb-2 text-gray-700">
              Validated Subscription Details: <span className="subscription-result-string">{validateResult.subscription}</span>
            </p>
          </div>

          {generatedSubscriptions && (
            <div className="mt-4" ref={generatedSubscriptionsRef}>
              <p className="mb-2 text-gray-700">Generated Subscriptions:</p>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={{ textAlign: 'left', borderBottom: '1px solid #ccc', padding: '4px 8px' }}>Subscription</th>
                    <th style={{ textAlign: 'left', borderBottom: '1px solid #ccc', padding: '4px 8px' }}>Product</th>
                    <th style={{ textAlign: 'left', borderBottom: '1px solid #ccc', padding: '4px 8px' }}>User Count</th>
                    <th style={{ textAlign: 'left', borderBottom: '1px solid #ccc', padding: '4px 8px' }}>Rack Count</th>
                    <th style={{ textAlign: 'left', borderBottom: '1px solid #ccc', padding: '4px 8px' }}>Start Date</th>
                    <th style={{ textAlign: 'left', borderBottom: '1px solid #ccc', padding: '4px 8px' }}>End Date</th>
                  </tr>
                </thead>
                <tbody>
                  {generatedSubscriptions.map((sub, index) => (
                    <tr
                      key={`${sub.subscription}-${index}`}
                      style={sub.subscription === validateResult?.subscription ? { backgroundColor: '#ecfdf5' } : undefined}
                    >
                      <td className="subscription-result-string" style={{ padding: '4px 8px' }}>{sub.subscription}</td>
                      <td style={{ padding: '4px 8px' }}>{sub.Product}</td>
                      <td style={{ padding: '4px 8px' }}>{sub.UserCount ?? ''}</td>
                      <td style={{ padding: '4px 8px' }}>{sub.RackCount ?? ''}</td>
                      <td style={{ padding: '4px 8px' }}>{sub.StartDateFormatted}</td>
                      <td style={{ padding: '4px 8px' }}>{sub.EndDateFormatted}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="grid gap-2" ref={validateResultRef}>
            <EditTextControl id="val-valid" name="valid" label="Valid" value={String(validateResult.valid)} disabled />
            <EditTextControl id="val-product" name="product" label="Product" value={String(validateResult.product ?? '')} disabled />
            <EditTextControl id="val-productName" name="productName" label="Product Name" value={String(validateResult.productName ?? '')} disabled />
            <EditTextControl id="val-byUser" name="byUser" label="By User" value={String(validateResult.byUser ?? '')} disabled />
            <EditTextControl id="val-count" name="count" label="Count" value={String(validateResult.count ?? '')} disabled />
            <EditTextControl id="val-dateStart" name="dateStart" label="Start Date" value={validateResult.dateStart ? toIsoDate(validateResult.dateStart) : ''} disabled />
            <EditTextControl id="val-dateEnd" name="dateEnd" label="End Date" value={validateResult.dateEnd ? toIsoDate(validateResult.dateEnd) : ''} disabled />
            <EditTextControl id="val-scheme" name="scheme" label="Scheme" value={String(validateResult.scheme ?? '')} disabled />
            <EditTextControl id="val-major" name="major" label="Major" value={String(validateResult.major ?? '')} disabled />
            <EditTextControl id="val-minor" name="minor" label="Minor" value={String(validateResult.minor ?? '')} disabled />
            <EditTextControl id="val-uniqueSNo" name="uniqueSNo" label="Unique Serial No" value={String(validateResult.uniqueSNo ?? '')} disabled />
          </div>
          {validateErrJson && <p className="text-xs text-gray-500 mt-2">errJson: {validateErrJson}</p>}
        </div>
      )}
    </div>
  );
}

export default CreateSubscription;
export { CreateSubscription };
