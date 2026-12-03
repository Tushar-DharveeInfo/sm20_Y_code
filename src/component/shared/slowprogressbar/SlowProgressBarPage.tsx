// src/pages/database/SlowProgressBarPage.tsx
/**
 * Service Call Flow - Real-time Progress Updates via SSE
 * ========================================================
 *
 * This page demonstrates Server-Sent Events for real-time progress updates:
 *
 * Step 1: User clicks "Start Task"
 *         ↓ Generate unique clientId
 *         → Connect to SSE: GET /sm20expapi/event/events?clientId=xxx
 *
 * Step 2: POST request to expserver
 *         ↓ POST to task.fetchUrl with clientId + task.payload
 *         → expserver starts async process
 *
 * Step 3: expserver performs the long-running task
 *         ↓ For each unit of work:
 *         → do work
 *         → sendSSEEvent('progress', {...}, clientId)
 *
 * Step 4: Browser receives SSE events
 *         ↓ EventSource listener receives 'progress' events
 *         → Update SlowProgressBar component
 *         → Prepend record info to array
 *
 * Step 5: Completion
 *         ↓ Final event with type: 'complete'
 *         → Display summary
 *         → Close SSE connection
 *
 * Features demonstrated:
 * - Server-Sent Events (SSE) for one-way server→client updates
 * - Real-time progress tracking
 * - SlowProgressBar component from @n20a/libform
 * - Async long-running operations with live feedback
 * - Parameterized so the same page can drive any server-side task
 *   (database inserts, file processing, batch jobs, etc.), each with
 *   its own fetch URL, payload, timeout, titles and error messages.
 * 
 * const API_AUTH_TOKEN = import.meta.env.VITE_API_AUTH_TOKEN || '';
const TASK_SERVER_URL = 'http://localhost:6471';
const DEFAULT_FETCH_TIMEOUT_MS = 15000;
 * 
 * 
 */
import { useState, useEffect, useRef } from 'react';
import { SlowProgressBar } from '@n20a/libform';
import './SlowProgressBarPage.css';

const API_AUTH_TOKEN = import.meta.env.VITE_API_AUTH_TOKEN || '';
const TASK_SERVER_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:6471';
const DEFAULT_FETCH_TIMEOUT_MS = 15000;

interface ProgressRecord {
  index: number;
  name: string;
  shortname: string;
  email: string;
  status: string;
  timestamp: string;
  error?: string;
}

interface ProgressData {
  type: 'start' | 'update' | 'complete' | 'error';
  message: string;
  total?: number;
  current?: number;
  progress?: number;
  recordInfo?: ProgressRecord;
  data?: ProgressRecord[];
  summary?: {
    total: number;
    successful: number;
    failed: number;
  };
  error?: string;
  hasError?: boolean;
}

/** Describes a single server task this page can drive, and how to talk about it in the UI. */
interface TaskConfig {
  diagnose: boolean;
  /** Page heading, e.g. "SlowProgressBar Demo - Real-time SSE Progress" */
  pageTitle: string;

  /** Title shown inside the SlowProgressBar / progress card, e.g. "Database Insert Progress" */
  progressTitle: string;
  /** Label for the start button while idle, e.g. "Start Adding 100 Records" */
  startButtonLabel: string;
  /** Label for the start button while running, e.g. "Adding Records..." */
  runningButtonLabel: string;
  /** Base server URL, e.g. "http://localhost:6471" */
  serverUrl?: string;
  /** Endpoint path (relative to serverUrl) that kicks off the task, e.g. "/sm20expapi/mssql/addrecords" */
  fetchPath: string;
  /** Extra payload merged with { clientId } in the POST body */
  payload?: Record<string, unknown>;
  /** Fetch timeout in ms before the request is aborted */
  timeoutMs?: number;
  /** Message shown while the SSE connection is being established */
  connectingMessage?: string;
  /** Message shown right before the POST request is sent, e.g. "Starting database inserts..." */
  startingMessage?: string;
  /** Message shown when the SSE connection itself fails */
  sseErrorMessage?: string;
  /** Fallback message for unexpected failures */
  genericErrorMessage?: string;
}

const DEFAULT_TASK: TaskConfig = {
  diagnose: false,
  pageTitle: 'Progress Bar SSE Progress',

  progressTitle: 'Database Insert Progress',
  startButtonLabel: 'Start Adding 50 Records',
  runningButtonLabel: 'Adding Records...',
  serverUrl: TASK_SERVER_URL,
  fetchPath: '/sm20expapi/mssql/addrecords',
  connectingMessage: 'Connecting to SSE...',
  startingMessage: 'Starting database inserts...',
  sseErrorMessage: 'SSE connection error - check sm20expserver is running on port 6471',
  genericErrorMessage: 'Unknown error occurred while starting the task',
};

interface ISlowProgressBarPageProps {
  task?: TaskConfig;
}
/*
To use for a different server task elsewhere, pass task={{ ...fields }} conforming to TaskConfig.
*/
const SlowProgressBarPage = ({ task = DEFAULT_TASK }: ISlowProgressBarPageProps) => {
  const [clientId] = useState(`client-${Date.now()}-${Math.random().toString(36).substring(7)}`);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progressData, setProgressData] = useState<ProgressRecord[]>([]);
  const [currentProgress, setCurrentProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [summary, setSummary] = useState<{ total: number; successful: number; failed: number } | null>(null);
  const [sseConnected, setSseConnected] = useState(false);
  const [eventsReceived, setEventsReceived] = useState(0);

  const eventSourceRef = useRef<EventSource | null>(null);
  const expserverUrl = task.serverUrl || TASK_SERVER_URL;

  const connectingMessage = task.connectingMessage ?? 'Connecting to SSE...';
  const startingMessage = task.startingMessage ?? 'Starting task...';
  const sseErrorMessage = task.sseErrorMessage ?? `SSE connection error - check the server is reachable at ${expserverUrl}`;
  const genericErrorMessage = task.genericErrorMessage ?? 'Unknown error occurred while starting the task';

  // Setup SSE event handlers (reusable)
  const setupSSEHandlers = (eventSource: EventSource) => {
    // Handle connection opened
    eventSource.onopen = () => {
      console.log('✅ SSE connection opened successfully');
      setSseConnected(true);
      setError(null);
    };

    // Handle 'connected' event sent by server
    eventSource.addEventListener('connected', (event) => {
      try {
        const data = JSON.parse(event.data);
        console.log('🔗 SSE connected event:', data);
      } catch (parseErr) {
        console.error('❌ Failed to parse SSE "connected" event payload:', parseErr, event.data);
      }
      setEventsReceived(prev => prev + 1);
    });

    eventSource.addEventListener('progress', (event) => {
      let data: ProgressData;
      try {
        data = JSON.parse(event.data);
      } catch (parseErr) {
        console.error('❌ Failed to parse SSE "progress" event payload:', parseErr, event.data);
        setError('Received an unreadable progress update from the server.');
        return;
      }

      console.log('📡 SSE event received:', data);
      setEventsReceived(prev => prev + 1);

      setStatusMessage(data.message);

      if (data.progress !== undefined) {
        setCurrentProgress(data.progress);
      }

      // Prepend new record to the beginning of the array
      if (data.recordInfo) {
        console.log('✅ Record data:', data.recordInfo);
        setProgressData(prev => [data.recordInfo!, ...prev]);
      }

      // Handle completion
      if (data.type === 'complete') {
        setIsRunning(false);
        if (data.summary) {
          setSummary(data.summary);
        }
        // Disconnect SSE after completion
        setTimeout(() => {
          if (eventSourceRef.current) {
            console.log('🔌 Disconnecting SSE after completion');
            eventSourceRef.current.close();
            eventSourceRef.current = null;
            setSseConnected(false);
          }
        }, 1000); // Small delay to ensure last event is processed
      }

      // Handle errors
      if (data.type === 'error') {
        setError(data.error || genericErrorMessage);
        setIsRunning(false);
      }
    });

    eventSource.onerror = (err) => {
      console.error('❌ SSE Error:', err);
      setSseConnected(false);
      setError(sseErrorMessage);
      setIsRunning(false);
    };
  };

  // Cleanup SSE connection on unmount
  useEffect(() => {
    return () => {
      if (eventSourceRef.current) {
        console.log('🔌 Disconnecting SSE on component unmount');
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
    };
  }, []);

  const startTask = async () => {
    setIsRunning(true);
    setError(null);
    setProgressData([]);
    setCurrentProgress(0);
    setStatusMessage(connectingMessage);
    setSummary(null);
    setEventsReceived(0);

    try {
      // Close existing SSE connection if any
      if (eventSourceRef.current) {
        console.log('🔌 Closing existing SSE connection');
        eventSourceRef.current.close();
        eventSourceRef.current = null;
        setSseConnected(false);
      }

      // Create new SSE connection
      // Native EventSource can't set custom headers, so the session token is passed via ?token=
      // (sm20expserver's auth middleware accepts this as a fallback for SSE routes specifically).
      console.log('🔗 Establishing SSE connection for clientId:', clientId);
      let eventSource: EventSource;
      try {
        eventSource = new EventSource(`${expserverUrl}/sm20expapi/event/events?clientId=${clientId}&token=${encodeURIComponent(API_AUTH_TOKEN)}`);
      } catch (sseConnectErr) {
        throw new Error(`Failed to open SSE connection to ${expserverUrl}: ${sseConnectErr instanceof Error ? sseConnectErr.message : String(sseConnectErr)}`);
      }
      setupSSEHandlers(eventSource);
      eventSourceRef.current = eventSource;

      // Wait a moment for SSE to connect
      await new Promise(resolve => setTimeout(resolve, 500));

      setStatusMessage(startingMessage);

      // Start the task with an enforced timeout so a hung server can't block the UI forever
      const timeoutMs = task.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

      let response: Response;
      try {
        response = await fetch(`${expserverUrl}${task.fetchPath}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(API_AUTH_TOKEN ? { Authorization: `nzSessionId ${API_AUTH_TOKEN}` } : {})
          },
          body: JSON.stringify({ clientId, ...(task.payload ?? {}) }),
          signal: controller.signal,
        });
      } catch (fetchErr) {
        if (fetchErr instanceof DOMException && fetchErr.name === 'AbortError') {
          throw new Error(`Request to ${task.fetchPath} timed out after ${timeoutMs}ms`);
        }
        throw new Error(`Network error calling ${task.fetchPath}: ${fetchErr instanceof Error ? fetchErr.message : String(fetchErr)}`);
      } finally {
        clearTimeout(timeoutId);
      }

      if (!response.ok) {
        let serverMessage = '';
        try {
          const errorBody = await response.json();
          serverMessage = errorBody?.message || errorBody?.error || '';
        } catch {
          // Response body wasn't JSON (or was empty) - fall back to the status text below.
        }
        throw new Error(serverMessage || `HTTP error! status: ${response.status} ${response.statusText}`);
      }

      let data: { message?: string };
      try {
        data = await response.json();
      } catch (jsonErr) {
        throw new Error(`Server returned an invalid response: ${jsonErr instanceof Error ? jsonErr.message : String(jsonErr)}`);
      }

      console.log('Started task:', data);
      if (data.message) {
        setStatusMessage(data.message);
      }
    }
    catch (err)
    {
      setError(err instanceof Error ? err.message : genericErrorMessage);
      setIsRunning(false);

      // Disconnect SSE on error
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
        setSseConnected(false);
      }
    }
  };

  const resetTaskProgress = () => {
    // Disconnect SSE if connected
    if (eventSourceRef.current) {
      console.log('🔌 Disconnecting SSE on reset');
      eventSourceRef.current.close();
      eventSourceRef.current = null;
      setSseConnected(false);
    }

    setProgressData([]);
    setCurrentProgress(0);
    setStatusMessage('');
    setSummary(null);
    setError(null);
    setEventsReceived(0);
    setIsRunning(false);
  };

  return (
    <div className="page">
      <div className="card">
        {task.diagnose && (
          
        <div className="card-body">
          <h3>
            SSE Connection Info
            {/* {task.pageTitle} */}
          </h3>
          {/* <p>Client ID: <code>{clientId}</code></p> */}
          <p>SSE Endpoint: <code>{expserverUrl}/sm20expapi/event/events?clientId={clientId}</code></p>
          <p>SSE Connection: <span style={{
            color: sseConnected ? 'green' : 'red',
            fontWeight: 'bold'
          }}>
            {sseConnected ? '🟢 Connected' : '🔴 Disconnected'}
          </span></p>
          <p>Events Received: {eventsReceived}</p>
          <p>Records in State: {progressData.length}</p>
          <p>Process Status: <span className={isRunning ? 'status-success' : 'status-info'}>
            {isRunning ? '🟢 Running' : '⚪ Ready'}
          </span></p>
        </div>
        )}
      </div>

      <div className="card">
        <div className="card-body">
          <div className="button-group slow-progress-button-group">
            <button
              onClick={startTask}
              disabled={isRunning}
              className="button button-primary"
            >
              {isRunning ? `⏳ ${task.runningButtonLabel}` : `▶ ${task.startButtonLabel}`}
            </button>
            <button
              onClick={resetTaskProgress}
              disabled={isRunning}
              className="button button-secondary"
            >
              🔄 Reset
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="alert alert-error">
          <strong>Error:</strong> {error}
        </div>
      )}

      {(isRunning || summary) && (
        <div className="card">
          <div className="card-header">
            <h3>Progress</h3>
          </div>
          <div className="card-body">
            <div style={{ marginBottom: '20px' }}>
              <div style={{
                width: '100%',
                height: '30px',
                backgroundColor: '#f0f0f0',
                borderRadius: '15px',
                overflow: 'hidden',
                position: 'relative'
              }}>
                <div style={{
                  width: `${currentProgress}%`,
                  height: '100%',
                  backgroundColor: currentProgress === 100 ? '#4CAF50' : '#2196F3',
                  transition: 'width 0.3s ease',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'white',
                  fontWeight: 'bold'
                }}>
                  {currentProgress}%
                </div>
              </div>
            </div>
            
            {summary ? (
              <div style={{ marginTop: '15px', padding: '10px', backgroundColor: '#e8f5e9', borderRadius: '5px' }}>
                <strong>
                  Total: {summary.total}, Successful: {summary.successful}, Failed: {summary.failed}
                </strong>
              </div>
            ):<p><strong>Status:</strong> {statusMessage}</p>}
          </div>
        </div>
      )}

            <p className="info-text" style={{ marginTop: '10px' }}>
              📝 Showing {progressData.length} records. New records appear at the top.
            </p>

      {progressData.length > 0 && (
        <div className="card">
          {/* <div className="card-header">
            <h3>SlowProgressBar - Recent Records (Latest First)</h3>
          </div> */}
          <div className="card-body">
            {/* <div style={{ marginBottom: '20px', padding: '10px', backgroundColor: '#f5f5f5', borderRadius: '5px' }}>
              <strong>Debug Info:</strong> {progressData.length} records loaded
            </div> */}
            <div className="slow-progress-scroll-container">
              <SlowProgressBar
                Title={task.progressTitle}
                ProgressBarArray={progressData.map(record => ({
                  Seq: record.index,
                  Key: `record-${record.index}`,
                  DateTime: record.timestamp,
                  Status: record.status === 'success' ? 'Success' : 'Error',
                  Message: `[${record.index}] ${record.name} (${record.shortname}) - ${record.email}${record.error ? ` - Error: ${record.error}` : ''}`
                }))}
                maxCards={20}
                refreshms={100}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export { type TaskConfig, DEFAULT_TASK };
export type { ISlowProgressBarPageProps };

export { SlowProgressBarPage };
export default SlowProgressBarPage;
