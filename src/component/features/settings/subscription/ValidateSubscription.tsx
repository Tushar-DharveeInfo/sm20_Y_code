import { useEffect, useRef, useState } from 'react';
import './ValidateSubscription.css';
import { validateSubscription } from './license/license.js'; 
import { EditTextControl } from '@n20a/libform';

// Shape of the `data` object returned by validateSubscription
// (see createEmptyProfile() in ../license/license.js).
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

// yyyy-mm-dd. Reads UTC components since license.js always returns
// start/end dates normalized to midnight UTC.
function toIsoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

export interface IValidateSubscriptionProps {
  /** Optional subscription string to pre-fill the input with when the popup opens. */
  initialSubscription?: string;
  /** Called after a validation attempt completes (success or failure). */
  onValidated?: (data: ISubscriptionProfile, errJson: string) => void;
}

/**
 * Self-contained "Validate a Subscription" widget: a trigger button that
 * opens a popup to enter a subscription string, and a results panel showing
 * the decoded subscription details after validation.
 */
export function ValidateSubscription({ initialSubscription, onValidated }: IValidateSubscriptionProps) {
  const [showPopup, setShowPopup] = useState(false);
  const [input, setInput] = useState(initialSubscription ?? '');
  const [inputError, setInputError] = useState<string | null>(null);
  const [result, setResult] = useState<ISubscriptionProfile | null>(null);
  const [errJson, setErrJson] = useState<string | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (result) {
      scrollBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [result]);

  const handleOverlayClick = (event: React.MouseEvent) => {
    if (event.target === event.currentTarget) {
      setShowPopup(false);
    }
  };

  const handleOpen = () => {
    setInputError(null);
    setInput(initialSubscription ?? '');
    setShowPopup(true);
  };

  const handleValidate = () => {
    setInputError(null);

    const trimmed = input.trim();
    if (!trimmed) {
      setInputError('Enter a subscription string.');
      return;
    }

    const validated = validateSubscription({ subscription: trimmed }) as {
      data: ISubscriptionProfile;
      errJson: string;
    };

    setResult(validated.data);
    setErrJson(validated.errJson);
    setShowPopup(false);
    onValidated?.(validated.data, validated.errJson);
  };

  return (
    <div className="vs-root">
      <div className="vs-sticky-header">
        <button type="button" className="vs-trigger-button" onClick={handleOpen}>
          <span>✅</span>
          <span>Validate a Subscription</span>
        </button>
      </div>

      {showPopup && (
        <div className="vs-overlay" onClick={handleOverlayClick}>
          <div className="vs-popup">
            <div className="vs-popup-header">
              <h3>Validate a Subscription</h3>
              <button className="vs-close-button" onClick={() => setShowPopup(false)}>✕</button>
            </div>
            <div className="vs-popup-content">
              <EditTextControl
                id="validate-subscription-input"
                name="subscription"
                label="Subscription String"
                placeholder="e.g. N07S-E22A-MCFN-10AD-0F67"
                value={input}
                onChange={(value) => setInput(value)}
              />

              {inputError && <div className="vs-error">{inputError}</div>}

              <div className="vs-popup-actions">
                <button
                  type="button"
                  className="vs-btn vs-btn-secondary"
                  onClick={() => setShowPopup(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="vs-btn vs-btn-primary"
                  onClick={handleValidate}
                >
                  Validate
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {result && (
        <div className="vs-result vs-scroll-body" ref={scrollBodyRef}>
          <p className="vs-result-label">Validated Subscription Details:</p>
          <div className="vs-result-string">{result.subscription}</div>
          <div className="vs-result-grid" ref={resultRef}>
            <EditTextControl id="val-valid" name="valid" label="Valid" value={String(result.valid)} disabled />
            <EditTextControl id="val-product" name="product" label="Product" value={String(result.product ?? '')} disabled />
            <EditTextControl id="val-productName" name="productName" label="Product Name" value={String(result.productName ?? '')} disabled />
            <EditTextControl id="val-byUser" name="byUser" label="By User" value={String(result.byUser ?? '')} disabled />
            <EditTextControl id="val-count" name="count" label="Count" value={String(result.count ?? '')} disabled />
            <EditTextControl id="val-dateStart" name="dateStart" label="Start Date" value={result.dateStart ? toIsoDate(result.dateStart) : ''} disabled />
            <EditTextControl id="val-dateEnd" name="dateEnd" label="End Date" value={result.dateEnd ? toIsoDate(result.dateEnd) : ''} disabled />
            <EditTextControl id="val-scheme" name="scheme" label="Scheme" value={String(result.scheme ?? '')} disabled />
            <EditTextControl id="val-major" name="major" label="Major" value={String(result.major ?? '')} disabled />
            <EditTextControl id="val-minor" name="minor" label="Minor" value={String(result.minor ?? '')} disabled />
            <EditTextControl id="val-uniqueSNo" name="uniqueSNo" label="Unique Serial No" value={String(result.uniqueSNo ?? '')} disabled />
          </div>
          {errJson && <p className="vs-result-errjson">errJson: {errJson}</p>}
        </div>
      )}
    </div>
  );
}
