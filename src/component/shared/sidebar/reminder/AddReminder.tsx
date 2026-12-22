import { useCallback, useEffect, useRef, useState, useMemo } from 'react';
import { Notes } from '@n20a/libavnotes';
import type { INote } from '@n20a/libavnotes';
import '@n20a/libavnotes/style.css';
import { DateControl } from '@n20a/libform';
import '@n20a/libform/style.css';
import { Attach24x24, Delete24x24, Info24x24 } from '@n20a/libicon';
import { FnGetCssVariable } from '../../../appcontainer/allcommon/FnGetCssVariable';
import { handleContainerKeyDown } from '../../allcommon/basic/FnHandleContainerKeyDown';
import { IImage } from '../../allinterface/basic/IImage';
import { ActionImage } from '../../basic/actionimage/ActionImage';
import { Label } from '../../basic/label/Label';
import { Image } from '../../basic/image/Image';
import { YesNoFormContainer } from '../../basic/yesnoformcontainer/YesNoFormContainer';
import { useMainAppContext } from '../../context/hooks/MainAppHooks';
import { useStatusBarContext } from '../../context/hooks/StatusBarHooks';
import { useSmDataContext } from '../../context/hooks/SmDataHooks';
import { useReminders, useFileDownload, useFileDelete, useFirestore } from '@n20a/libfsdb';
import type { IReminderDoc } from '@n20a/libfsdb';
import { useUploadRemoteFile } from '../../allcommon/UploadRemoteFileHooks';
import { useReminderNameResolvers } from '../../allcommon/dataset/ContactsDataStore';
import { FnLogActivity, formatActivityActor } from '../../allcommon/basic/FnLogActivity';
import { FnIsProspectMenuFeature } from '../../allcommon/searchfilter/FnGetClientExplorerAutoFilter';
import { ActivityLogMessages } from '../../allcommon/basic/ActivityLogMessages';
import { ITreeNode } from '../../allinterface/tree/ITreeControl';
import './AddReminder.css';
import '../../../features/appqa/reminder/Reminder.css';
import '../notes/FqaNotes.css';

interface IAddReminder {
	uniqueName: string;
	featureId?: string;
	selectedNode?: ITreeNode;
}

interface IReminderItem extends IReminderDoc {
	id?: string;
	bid: string;
	cid: string;
	datecreated?: string;
}

function getFormattedDate(date: Date): string {
	if (!date || isNaN(date.getTime())) return '';
	const year = date.getFullYear();
	if (year < 1970 || year > 2100) return '';
	const month = String(date.getMonth() + 1).padStart(2, '0');
	const day = String(date.getDate()).padStart(2, '0');
	return `${year}-${month}-${day}`;
}

function getTomorrowDateString(): string {
	const d = new Date();
	d.setDate(d.getDate() + 1);
	return getFormattedDate(d);
}

function getTodayDateString(): string {
	return getFormattedDate(new Date());
}

function parseToIsoDate(dateStr: string): string {
	if (!dateStr) return '';
	const slashMatch = dateStr.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
	if (slashMatch) {
		const m = slashMatch[1].padStart(2, '0');
		const d = slashMatch[2].padStart(2, '0');
		const y = slashMatch[3];
		const parsed = new Date(Number(y), Number(m) - 1, Number(d));
		if (!isNaN(parsed.getTime())) {
			return getFormattedDate(parsed);
		}
		return '';
	}
	const isoMatch = dateStr.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
	if (isoMatch) {
		const y = isoMatch[1];
		const m = isoMatch[2].padStart(2, '0');
		const d = isoMatch[3].padStart(2, '0');
		const parsed = new Date(Number(y), Number(m) - 1, Number(d));
		if (!isNaN(parsed.getTime())) {
			return getFormattedDate(parsed);
		}
		return '';
	}
	const parsed = Date.parse(dateStr);
	if (!isNaN(parsed)) {
		return getFormattedDate(new Date(parsed));
	}
	return '';
}

function formatDueDateDisplay(raw: unknown): string {
	if (!raw) return '';
	let result = '';
	if (typeof raw === 'string') {
		const trimmed = raw.trim();
		if (
			!trimmed ||
			trimmed === '[object Object]' ||
			trimmed.includes('[object') ||
			trimmed.toLowerCase() === 'undefined' ||
			trimmed.toLowerCase() === 'null' ||
			trimmed.toLowerCase() === 'invalid date'
		) {
			return '';
		}
		result = parseToIsoDate(trimmed);
	} else if (typeof raw === 'number' && !isNaN(raw) && raw > 0) {
		const d = new Date(raw);
		if (!isNaN(d.getTime())) {
			result = getFormattedDate(d);
		}
	} else if (typeof raw === 'object') {
		if ('toDate' in (raw as Record<string, unknown>) && typeof (raw as Record<string, any>).toDate === 'function') {
			try {
				const d = (raw as Record<string, any>).toDate();
				if (d instanceof Date && !isNaN(d.getTime())) {
					result = getFormattedDate(d);
				}
			} catch {
				// ignore
			}
		} else if ('seconds' in (raw as Record<string, unknown>) && typeof (raw as Record<string, any>).seconds === 'number') {
			try {
				const d = new Date((raw as Record<string, any>).seconds * 1000);
				if (!isNaN(d.getTime())) {
					result = getFormattedDate(d);
				}
			} catch {
				// ignore
			}
		} else if (raw instanceof Date && !isNaN(raw.getTime())) {
			result = getFormattedDate(raw);
		}
	}

	if (result && /^\d{4}-\d{2}-\d{2}$/.test(result) && !result.includes('NaN')) {
		return result;
	}
	// If not able to format, remove the due date (return empty string)
	return '';
}

function isDateInFuture(dateStr: string): boolean {
	if (!dateStr) return false;
	const iso = parseToIsoDate(dateStr);
	if (!iso) return false;
	const todayStr = getTodayDateString();
	return iso > todayStr;
}

function isBusinessExplorerNode(node?: ITreeNode): boolean {
	const nodeType = node?.NodeType?.toLowerCase() ?? '';
	return nodeType === 'business' || nodeType === 'contact';
}

function resolveBidCid(selection: { bid?: string; cid?: string }, node?: ITreeNode): { bid: string; cid: string } {
	const bidFromSelection = String(selection.bid ?? '').trim();
	const cidFromSelection = String(selection.cid ?? '').trim();
	if (bidFromSelection) {
		return { bid: bidFromSelection, cid: cidFromSelection };
	}

	if (!isBusinessExplorerNode(node)) {
		return { bid: '', cid: '' };
	}

	if (String(node?.NodeType ?? '').toLowerCase() === 'contact') {
		return {
			bid: String(node?.bid ?? node?.parentEntID ?? '').trim(),
			cid: String(node?.cid ?? node?.NodeEntID ?? node?.key ?? '').trim(),
		};
	}

	return {
		bid: String(node?.bid ?? node?.NodeEntID ?? node?.key ?? '').trim(),
		cid: '',
	};
}

function generateUniqueFileName(bid: string, cid: string, originalFileName: string): string {
	const now = new Date();
	const yy = String(now.getFullYear()).slice(-2);
	const mm = String(now.getMonth() + 1).padStart(2, '0');
	const dd = String(now.getDate()).padStart(2, '0');
	const hh = String(now.getHours()).padStart(2, '0');
	const min = String(now.getMinutes()).padStart(2, '0');
	const ss = String(now.getSeconds()).padStart(2, '0');
	const yymmddhhmmss = `${yy}${mm}${dd}${hh}${min}${ss}`;

	const baseName = originalFileName ? originalFileName.split('/').pop()?.split('\\').pop() || '' : '';
	let cleanName = baseName.replace(/^[^-]+-[^-]+-\d{12}-/, '');
	if (!cleanName) {
		cleanName = 'attachment.png';
	}
	return `${bid}-${cid}-${yymmddhhmmss}-${cleanName}`;
}

function getCleanFileName(rawName: string): string {
	if (!rawName) return '';
	const base = rawName.split('/').pop() || rawName;
	const match = base.match(/^[^-]+-[^-]+-\d{12}-(.*)$/);
	return match ? match[1] : base;
}

function parseTodoDate(item: Record<string, any>): number {
	const raw = item.datecreated || item.duedate || item.lastupdated || item.updatedat || item.createdAt || item.dateupdated;
	if (raw) {
		if (typeof raw === 'object' && typeof raw.toDate === 'function') {
			return raw.toDate().getTime();
		}
		if (typeof raw === 'object' && typeof raw.seconds === 'number') {
			return raw.seconds * 1000;
		}
		const parsed = Date.parse(String(raw));
		if (!isNaN(parsed)) return parsed;
	}
	const id = String(item.id || item.reminderid || '');
	const match = id.match(/(\d{10,})/);
	if (match) return Number(match[1]);
	return 0;
}

function mapToTodoItem(record: Record<string, unknown>, index: number, defaultBid?: string, defaultCid?: string): IReminderItem {
	const docId = String(record.id || record.reminderid || record.docId || `reminder_${index}`);
	const rawFileName = record.filename ? String(record.filename).trim() : undefined;
	const bid = String(record.bid ?? defaultBid ?? '').trim();
	const cid = String(record.cid ?? defaultCid ?? '').trim();
	return {
		id: docId,
		bid,
		cid,
		btype: String(record.btype ?? ''),
		status: String(record.status ?? 'Open'),
		eqid: String(record.eqid ?? ''),
		whattodo: String(record.whattodo ?? record.title ?? record.message ?? ''),
		duedate: formatDueDateDisplay(record.duedate),
		addedby: String(record.addedby ?? ''),
		filename: rawFileName,
		datecreated: record.datecreated ? String(record.datecreated) : undefined,
	};
}

const AddReminder = (props: IAddReminder) => {
	const mainAppContext = useMainAppContext();
	const statusBarContext = useStatusBarContext();
	const smDataContext = useSmDataContext();
	const firestore = useFirestore();
	const isProspect = FnIsProspectMenuFeature(props.featureId);
	const { formatReminderMetaLabel, resolveBusinessName } = useReminderNameResolvers();
	const userInfo = mainAppContext.authSession;
	const authSession = mainAppContext.authSession;
	const userBid = String(authSession?.bid ?? userInfo?.bid ?? '').trim();
	const userCid = String(authSession?.cid ?? userInfo?.cid ?? '').trim();
	const noteby = authSession?.displayName ?? authSession?.username ?? userInfo?.username ?? userInfo?.email ?? 'User';
	const bucketName = authSession?.bucketName ?? 'n20-bucket-01';
	const baseFolder = authSession?.baseFolder ?? 'sm';

	// Resolve selected bid & cid from tree selection or node
	const resolvedTarget = useMemo(() => {
		return resolveBidCid(smDataContext.selection, props.selectedNode);
	}, [smDataContext.selection, props.selectedNode]);

	const selectedBid = resolvedTarget.bid;
	const selectedCid = resolvedTarget.cid;

	// Due Date state (must be in future, after today)
	const minFutureDate = useMemo(() => getTomorrowDateString(), []);
	const [dueDate, setDueDate] = useState<string>(getTomorrowDateString());
	const [dateError, setDateError] = useState<string>('');

	const createActivityLogRef = useRef(mainAppContext.createActivityLog);
	useEffect(() => {
		createActivityLogRef.current = mainAppContext.createActivityLog;
	}, [mainAppContext.createActivityLog]);

	const getStoragePath = useCallback((filename: string): string => {
		if (!filename) return '';
		if (filename.includes('/')) return filename;
		return `${bucketName}/${baseFolder}/smfiles/tickets/${filename}`;
	}, [bucketName, baseFolder]);

	const { loading, error, reminders, getReminders, createReminder, updateReminder, deleteReminder } = useReminders(
		selectedBid || undefined,
		selectedCid || undefined
	);
	const { upload: uploadRemoteFile, uploading: remoteUploading } = useUploadRemoteFile();
	const { downloadSingleFile, downloading } = useFileDownload();
	const { deleteFiles, deleting } = useFileDelete();

	const [reminderItems, setReminderItems] = useState<IReminderItem[]>([]);
	const [selectedItem, setSelectedItem] = useState<IReminderItem | null>(null);
	const [deleteItem, setDeleteItem] = useState<IReminderItem | null>(null);
	const [deleteOpen, setDeleteOpen] = useState(false);
	const [notesKey, setNotesKey] = useState(0);
	const [fileUploading, setFileUploading] = useState(false);

	const scrollRef = useRef<HTMLDivElement>(null);

	const [noteDetailsState, setNoteDetailsState] = useState<INote | undefined>({
		maxAudioRecordingTime: 0,
		maxVideoRecordingTime: 0,
		noteId: 'add-reminder-note',
		noteTitle: '',
		notecontent: '',
		notefile: undefined,
		notefileName: undefined,
		noteaudio: undefined,
		notevideo: undefined,
		noteCreatedAt: new Date(),
		allowAudio: false,
		allowVideo: false,
	});

	useEffect(() => {
		if (!selectedBid && !selectedCid) {
			setReminderItems([]);
			return;
		}
		void getReminders();
	}, [getReminders, selectedBid, selectedCid]);

	// Map and sort reminders returned by scoped useReminders(selectedBid, selectedCid)
	useEffect(() => {
		if (!selectedBid && !selectedCid) {
			setReminderItems([]);
			return;
		}
		if (Array.isArray(reminders)) {
			const mapped = reminders.map((item, index) => mapToTodoItem(item as unknown as Record<string, unknown>, index, userBid, userCid));
			const sorted = [...mapped].sort((a, b) => parseTodoDate(a) - parseTodoDate(b));
			setReminderItems(sorted);
		} else if (reminders === null) {
			setReminderItems([]);
		}
	}, [reminders, selectedBid, selectedCid, userBid, userCid]);

	// Auto-scroll to bottom of list when items update
	useEffect(() => {
		if (scrollRef.current) {
			scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
		}
	}, [reminderItems]);

	// Sync loading state with status bar
	useEffect(() => {
		const isBusy = Boolean(loading || remoteUploading || fileUploading || downloading || deleting);
		statusBarContext?.setIsLoading?.(isBusy);
	}, [loading, remoteUploading, fileUploading, downloading, deleting, statusBarContext]);

	useEffect(() => {
		if (error) {
			statusBarContext?.setFetchError?.([error]);
		}
	}, [error, statusBarContext]);

	const handleDownloadFile = useCallback(async (item: IReminderItem, event?: React.MouseEvent) => {
		event?.stopPropagation?.();
		const rawFileName = String(item.filename || '').trim();
		if (!rawFileName || rawFileName.startsWith('sample-file-')) {
			return;
		}

		const storagePath = getStoragePath(rawFileName);
		const cleanName = getCleanFileName(rawFileName);

		statusBarContext?.setIsLoading?.(true);
		statusBarContext?.setLoadingLabel?.('Downloading attachment...');
		try {
			const res = await downloadSingleFile(storagePath);
			if (!res?.success) {
				const errMsg = String(res?.error || res?.message || 'Failed to download attachment.');
				console.error('AddReminder: downloadSingleFile failed', res?.error, res?.message);
				statusBarContext?.setFetchError?.([errMsg]);
				return;
			}
			const downloadUrl = res?.blobUrl;
			if (downloadUrl) {
				const link = document.createElement('a');
				link.href = downloadUrl;
				link.download = cleanName || 'attachment';
				document.body.appendChild(link);
				link.click();
				document.body.removeChild(link);
			} else {
				const errMsg = String(res?.error || res?.message || 'Failed to download attachment.');
				console.error('AddReminder: no downloadUrl returned', res);
				statusBarContext?.setFetchError?.([errMsg]);
			}
		} catch (err) {
			const errMsg = err instanceof Error ? err.message : 'Failed to download attachment.';
			console.error('AddReminder: handleDownloadFile error', err);
			statusBarContext?.setFetchError?.([errMsg]);
		} finally {
			statusBarContext?.setIsLoading?.(false);
			statusBarContext?.setLoadingLabel?.('');
		}
	}, [downloadSingleFile, getStoragePath, statusBarContext]);

	const resetEditor = useCallback(() => {
		setSelectedItem(null);
		setDueDate(getTomorrowDateString());
		setDateError('');
		setNoteDetailsState({
			maxAudioRecordingTime: 0,
			maxVideoRecordingTime: 0,
			noteId: 'add-reminder-note',
			noteTitle: '',
			notecontent: '',
			notefile: undefined,
			notefileName: undefined,
			noteaudio: undefined,
			notevideo: undefined,
			noteCreatedAt: new Date(),
			allowAudio: false,
			allowVideo: false,
		});
		setNotesKey((prev) => prev + 1);
	}, []);

	const handleSelectTodo = useCallback(async (item: IReminderItem) => {
		if (selectedItem === item) {
			resetEditor();
			return;
		}

		setSelectedItem(item);
		const rawDate = formatDueDateDisplay(item.duedate);
		if (rawDate) {
			setDueDate(rawDate);
		} else {
			setDueDate('');
		}
		setDateError(!rawDate || !isDateInFuture(rawDate) ? 'Due date must be in the future (after current date)' : '');

		const textContent = String(item.whattodo ?? '');
		const rawFileName = String(item.filename || '').trim();
		const hasFile = Boolean(rawFileName && !rawFileName.startsWith('sample-file-'));

		if (!hasFile) {
			setNoteDetailsState({
				maxAudioRecordingTime: 0,
				maxVideoRecordingTime: 0,
				noteId: item.id || 'add-reminder-note',
				noteTitle: item.status ?? '',
				notecontent: textContent,
				notefile: undefined,
				notefileName: undefined,
				noteaudio: undefined,
				notevideo: undefined,
				noteCreatedAt: new Date(),
				allowAudio: false,
				allowVideo: false,
			});
			setNotesKey((prev) => prev + 1);
			return;
		}

		const cleanName = getCleanFileName(rawFileName);
		setNoteDetailsState({
			maxAudioRecordingTime: 0,
			maxVideoRecordingTime: 0,
			noteId: item.id || 'add-reminder-note',
			noteTitle: item.status ?? '',
			notecontent: textContent,
			notefile: undefined,
			notefileName: cleanName,
			noteaudio: undefined,
			notevideo: undefined,
			noteCreatedAt: new Date(),
			allowAudio: false,
			allowVideo: false,
		});
		setNotesKey((prev) => prev + 1);

		const storagePath = getStoragePath(rawFileName);
		statusBarContext?.setIsLoading?.(true);
		statusBarContext?.setLoadingLabel?.('Loading attachment...');
		try {
			const res = await downloadSingleFile(storagePath);
			if (!res?.success) {
				console.error('AddReminder: downloadSingleFile failed', res?.error, res?.message);
				return;
			}
			const downloadUrl = res?.blobUrl;
			if (downloadUrl) {
				const response = await fetch(downloadUrl);
				const fileBlob = await response.blob();

				setNoteDetailsState({
					maxAudioRecordingTime: 0,
					maxVideoRecordingTime: 0,
					noteId: item.id || 'add-reminder-note',
					noteTitle: item.status ?? '',
					notecontent: textContent,
					notefile: fileBlob,
					notefileName: cleanName,
					noteaudio: undefined,
					notevideo: undefined,
					noteCreatedAt: new Date(),
					allowAudio: false,
					allowVideo: false,
				});
				setNotesKey((prev) => prev + 1);
			}
		} catch (err) {
			console.error('AddReminder: error downloading file for edit', err);
		} finally {
			statusBarContext?.setIsLoading?.(false);
			statusBarContext?.setLoadingLabel?.('');
		}
	}, [selectedItem, resetEditor, downloadSingleFile, getStoragePath, statusBarContext]);

	const handleCardClick = useCallback((item: IReminderItem) => {
		void handleSelectTodo(item);
	}, [handleSelectTodo]);

	const handleDeleteAttachment = useCallback(
		(objectType: 'file' | 'audio' | 'video', _objectData?: Blob | File) => {
			void objectType;
			void _objectData;
			setNoteDetailsState((prev) =>
				prev
					? {
						...prev,
						notefile: undefined,
						notefileName: undefined,
					}
					: prev
			);
			setSelectedItem((prev) =>
				prev
					? {
						...prev,
						filename: undefined,
					}
					: null
			);
		},
		[]
	);

	const sendTodo = useCallback(async (message: INote) => {
		const content = String(message.notecontent ?? '').trim();
		if (!content) {
			return;
		}

		// Validate future due date
		if (!dueDate || !isDateInFuture(dueDate)) {
			setDateError('Due date must be in the future (after current date)');
			setNoteDetailsState((prev) =>
				prev
					? {
						...prev,
						notecontent: String(message.notecontent ?? ''),
						notefile: message.notefile ?? prev.notefile,
						notefileName: message.notefileName ?? prev.notefileName,
					}
					: prev
			);
			setNotesKey((prev) => prev + 1);
			return;
		}
		setDateError('');

		const isoDueDate = parseToIsoDate(dueDate) || dueDate;

		const effectiveBid = selectedBid || userBid;
		const effectiveCid = selectedCid || userCid;
		const userShortName = String(userInfo?.username ?? userInfo?.email ?? authSession?.displayName ?? authSession?.username ?? 'User').trim();
		const now = new Date().toISOString();

		// Upload attached file if present
		let uploadedFileName = '';
		const attachedData = message.notefile;

		if (attachedData) {
			const rawFileName = message.notefileName
				|| (attachedData instanceof File ? attachedData.name : '')
				|| 'attachment.png';

			const existingFileName = selectedItem ? String(selectedItem.filename || '').trim() : '';
			const isSameAsExisting = Boolean(
				existingFileName && getCleanFileName(existingFileName) === rawFileName
			);

			if (isSameAsExisting) {
				uploadedFileName = existingFileName;
			} else {
				uploadedFileName = generateUniqueFileName(effectiveBid, effectiveCid, rawFileName);

				setFileUploading(true);
				statusBarContext?.setIsLoading?.(true);
				statusBarContext?.setLoadingLabel?.('Uploading attachment...');
				try {
					const uploadResult = await uploadRemoteFile({
						source: attachedData,
						bucket: bucketName,
						baseFolder: baseFolder,
						fileName: `smfiles/tickets/${uploadedFileName}`,
					});
					if (!uploadResult?.success) {
						console.error('AddReminder: uploadRemoteFile failed', uploadResult?.error, uploadResult?.message);
					}
				} catch (err) {
					console.error('AddReminder: uploadRemoteFile error', err);
				} finally {
					setFileUploading(false);
					statusBarContext?.setIsLoading?.(false);
					statusBarContext?.setLoadingLabel?.('');
				}
			}
		}

		if (selectedItem) {
			const reminderId = selectedItem.id;
			const finalFileName = uploadedFileName || '';
			const previousFileName = String(selectedItem.filename || '').trim();

			if (previousFileName && previousFileName !== finalFileName && !previousFileName.startsWith('sample-file-')) {
				try {
					statusBarContext?.setIsLoading?.(true);
					statusBarContext?.setLoadingLabel?.('Deleting previous attachment...');
					const oldStoragePath = getStoragePath(previousFileName);
					await deleteFiles([oldStoragePath]);
				} catch (err) {
					console.warn('AddReminder: error deleting previous attachment', err);
				} finally {
					statusBarContext?.setIsLoading?.(false);
					statusBarContext?.setLoadingLabel?.('');
				}
			}

			const updatedDoc: Record<string, unknown> = {
				bid: selectedItem.bid || effectiveBid,
				cid: selectedItem.cid || effectiveCid,
				btype: selectedItem.btype || 'Standard',
				status: selectedItem.status || 'Open',
				whattodo: content,
				duedate: isoDueDate,
				addedby: selectedItem.addedby || userShortName,
				filename: finalFileName,
			};

			setReminderItems((prev) =>
				prev.map((item) =>
					item === selectedItem || (reminderId && item.id === reminderId)
						? {
							...item,
							whattodo: content,
							duedate: isoDueDate,
							filename: finalFileName,
						}
						: item
				)
			);

			resetEditor();

			try {
				if (reminderId) {
					const result = await updateReminder(reminderId, updatedDoc);
					if (result && result.success !== false) {
						try {
							const targetId = String(props.selectedNode?.cid || props.selectedNode?.bid || props.selectedNode?.NodeEntID || '').trim();
							const rawTargetName = String(props.selectedNode?.Name ?? '').trim();
							const targetDisplay = rawTargetName && targetId && !rawTargetName.includes(targetId)
								? `${rawTargetName} (${targetId})`
								: (rawTargetName || targetId);
							const logMessage = ActivityLogMessages.reminders.updatedForTarget({
								actor: formatActivityActor(userCid || noteby, userBid, { businesses: smDataContext?.datasets?.businesses, prospects: smDataContext?.datasets?.prospects, contacts: smDataContext?.datasets?.contacts, authSession, isProspect }),
								targetName: targetDisplay,
								reminderId,
								reminderText: content,
							});
							await FnLogActivity({
								bid: isProspect ? (effectiveBid || userBid) : userBid,
								cid: userCid || noteby,
								message: logMessage,
								isProspect,
								firestore,
								createActivityLog: createActivityLogRef.current,
								updateDataset: smDataContext?.updateDataset,
								currentActivities: smDataContext?.datasets?.activities,
							});
						} catch (logErr) {
							console.error('AddReminder: createActivityLog failed', logErr);
						}
					} else {
						console.error('AddReminder: updateReminder failed', result?.error);
					}
				}
				await getReminders();
			} catch (err) {
				console.error('Error updating reminder:', err);
			}
			return;
		}

		// CREATE MODE
		const finalFilename = uploadedFileName || '';
		const newDocId = `reminder_${effectiveCid || effectiveBid}_${Date.now()}`;
		const newTodoDoc: Record<string, unknown> = {
			bid: effectiveBid,
			cid: effectiveCid,
			btype: 'Standard',
			status: 'Open',
			whattodo: content,
			duedate: isoDueDate,
			addedby: userShortName,
			filename: finalFilename,
		};

		const optimisticRow: IReminderItem = {
			id: newDocId,
			bid: effectiveBid,
			cid: effectiveCid,
			btype: 'Standard',
			status: 'Open',
			whattodo: content,
			duedate: isoDueDate,
			addedby: userShortName,
			filename: finalFilename,
			datecreated: now,
			eqid: ''
		};

		setReminderItems((prev) => [...prev, optimisticRow]);
		resetEditor();

		try {
			const result = await createReminder(newTodoDoc as unknown as Parameters<typeof createReminder>[0]);
			if (result && result.success !== false) {
				const createdId = result.id || newDocId;
				try {
					const targetId = String(props.selectedNode?.cid || props.selectedNode?.bid || props.selectedNode?.NodeEntID || '').trim();
					const rawTargetName = String(props.selectedNode?.Name ?? '').trim();
					const targetDisplay = rawTargetName && targetId && !rawTargetName.includes(targetId)
						? `${rawTargetName} (${targetId})`
						: (rawTargetName || targetId);
					const logMessage = ActivityLogMessages.reminders.createdForTarget({
						actor: formatActivityActor(userCid || noteby, userBid, { businesses: smDataContext?.datasets?.businesses, prospects: smDataContext?.datasets?.prospects, contacts: smDataContext?.datasets?.contacts, authSession, isProspect }),
						targetName: targetDisplay,
						reminderId: createdId,
						reminderText: content,
					});
					await FnLogActivity({
						bid: isProspect ? (effectiveBid || userBid) : userBid,
						cid: userCid || noteby,
						message: logMessage,
						isProspect,
						firestore,
						createActivityLog: createActivityLogRef.current,
						updateDataset: smDataContext?.updateDataset,
						currentActivities: smDataContext?.datasets?.activities,
					});
				} catch (logErr) {
					console.error('AddReminder: createActivityLog failed', logErr);
				}
			} else {
				console.error('AddReminder: createReminder failed', result?.error);
			}
			await getReminders();
		} catch (err) {
			console.error('Error creating reminder:', err);
		}
	}, [dueDate, selectedBid, userBid, selectedCid, userCid, userInfo, authSession, selectedItem, resetEditor, noteby, getStoragePath, deleteFiles, updateReminder, getReminders, createReminder, uploadRemoteFile, bucketName, baseFolder, statusBarContext]);

	const deleteImage: IImage = {
		uniqueName: 'add-reminder-delete-icon',
		source: (
			<Delete24x24
				size={FnGetCssVariable('--image-size-2')}
				fill="none"
				strokeWidth={1}
			/>
		),
		w: 'var(--image-size-2)',
		type: 'svg',
		tooltip: 'Click to Delete',
	};

	const handleDelete = (item: IReminderItem) => {
		setDeleteItem(item);
		setDeleteOpen(true);
	};

	const handleConfirmDelete = async () => {
		if (deleteItem) {
			if (selectedItem === deleteItem) {
				resetEditor();
			}

			const rawFileName = String(deleteItem.filename || '').trim();
			statusBarContext?.setIsLoading?.(true);
			statusBarContext?.setLoadingLabel?.('Deleting reminder...');
			try {
				if (rawFileName && !rawFileName.startsWith('sample-file-')) {
					try {
						statusBarContext?.setLoadingLabel?.('Deleting attachment...');
						const storagePath = getStoragePath(rawFileName);
						await deleteFiles([storagePath]);
					} catch (err) {
						console.error('AddReminder: error deleting file from cloud storage', err);
					}
				}

				setReminderItems((prev) => prev.filter((item) => item !== deleteItem && item.id !== deleteItem.id));

				const reminderId = deleteItem.id;
				if (reminderId) {
					statusBarContext?.setLoadingLabel?.('Deleting reminder...');
					const result = await deleteReminder(reminderId);
					if (result && result.success !== false) {
						try {
							const targetId = String(props.selectedNode?.cid || props.selectedNode?.bid || props.selectedNode?.NodeEntID || '').trim();
							const rawTargetName = String(props.selectedNode?.Name ?? '').trim();
							const targetDisplay = rawTargetName && targetId && !rawTargetName.includes(targetId)
								? `${rawTargetName} (${targetId})`
								: (rawTargetName || targetId);
							const logMessage = ActivityLogMessages.reminders.deletedForTarget({
								actor: formatActivityActor(userCid || noteby, userBid, { businesses: smDataContext?.datasets?.businesses, prospects: smDataContext?.datasets?.prospects, contacts: smDataContext?.datasets?.contacts, authSession, isProspect }),
								targetName: targetDisplay,
								reminderId,
								reminderText: String(deleteItem.whattodo ?? '').trim(),
							});
							await FnLogActivity({
								bid: isProspect ? (selectedBid || userBid) : userBid,
								cid: userCid || noteby,
								message: logMessage,
								isProspect,
								firestore,
								createActivityLog: createActivityLogRef.current,
								updateDataset: smDataContext?.updateDataset,
								currentActivities: smDataContext?.datasets?.activities,
							});
						} catch (logErr) {
							console.error('AddReminder: createActivityLog failed', logErr);
						}
					} else {
						console.error('AddReminder: deleteReminder failed', result?.error);
					}
				}
				await getReminders();
			} catch (err) {
				console.error('Error deleting reminder:', err);
			} finally {
				statusBarContext?.setIsLoading?.(false);
				statusBarContext?.setLoadingLabel?.('');
			}
		}
		setDeleteOpen(false);
		setDeleteItem(null);
	};

	const renderTodoIcon = (item: IReminderItem, index: number) => {
		const rawFileName = String(item.filename || '').trim();
		const hasFile = Boolean(rawFileName && !rawFileName.startsWith('sample-file-'));
		const cleanName = getCleanFileName(rawFileName);

		if (hasFile) {
			return (
				<div
					className="nz-info-image"
					style={{ cursor: 'pointer' }}
					onClick={(e) => {
						e.stopPropagation();
						void handleDownloadFile(item, e);
					}}
				>
					<Image
						uniqueName={`${props.uniqueName}-attach-${index}`}
						source={
							<Attach24x24
								size={FnGetCssVariable('--image-size-1')}
								fill="none"
								strokeWidth={1}
							/>
						}
						w="var(--image-size-2)"
						tooltip={`Click to download ${cleanName || 'file'}`}
					/>
				</div>
			);
		}

		return (
			<div className="nz-info-image">
				<Image
					uniqueName={`${props.uniqueName}-info-${index}`}
					source={
						<Info24x24
							size={FnGetCssVariable('--image-size-1')}
							fill="none"
							strokeWidth={1}
						/>
					}
					w="var(--image-size-2)"
					tooltip={String(item.status ?? '').trim().toLowerCase().startsWith('close') ? 'Closed' : (item.status || 'Info')}
				/>
			</div>
		);
	};

	const targetSummary = useMemo(() => {
		const bnameDisplay = selectedBid ? (resolveBusinessName(selectedBid) || selectedBid) : '';
		if (selectedBid && selectedCid) {
			return `Showing Reminder for Business: ${bnameDisplay} · Contact: ${selectedCid}`;
		}
		if (selectedBid) {
			return `Showing Reminder for Business: ${bnameDisplay}`;
		}
		return '';
	}, [selectedBid, selectedCid, resolveBusinessName]);

	return (
		<div
			className="nz-node-list-Container nz-fqa-add-reminder"
			tabIndex={1}
			onKeyDown={handleContainerKeyDown}
			key={props.uniqueName}
		>
			<div className="nz-notes-list-main-div">
				<div className="nz-notes-list-with-msg-box">
					<div className="nz-sub-header">
						<Label
							uniqueName={`${props.uniqueName}-header`}
							label="Add to Reminder"
						/>
					</div>

					<div className="nz-notes-list-scroll" ref={scrollRef}>
						{loading && (
							<div className="nz-notes-loading" style={{ padding: '10px' }}>
								<Label uniqueName="reminder-loading" label="Loading reminders..." />
							</div>
						)}
						{error && (
							<div className="nz-notes-error" style={{ padding: '10px', color: 'var(--danger, #ff4d4f)' }}>
								<Label uniqueName="reminder-error" label={typeof error === 'string' ? error : 'Failed to load reminders'} />
							</div>
						)}
						{!loading && !error && reminderItems.length === 0 && (
							<div className="nz-notes-empty" style={{ padding: '10px', textAlign: 'center', opacity: 0.7 }}>
								<Label uniqueName="reminder-empty" label="No Pending Reminders found" />
							</div>
						)}
						{!loading && reminderItems.map((item, index) => {
							const reminderKey = item.id ? item.id : `${item.bid}-${item.cid}-${index}`;
							const message = item.whattodo ?? '';
							const isSelected = selectedItem === item || (selectedItem?.id && item.id === selectedItem.id);
							const normalizedStatus = String(item.status ?? '').trim().toLowerCase();
							const isClosed = normalizedStatus === 'close' || normalizedStatus === 'closed';
							const statusLabel = isClosed ? 'Closed' : (item.status || '');
							const formattedDueDate = formatDueDateDisplay(item.duedate);
							return (
								<div
									className={`nz-node-list-box${isSelected ? ' nz-node-list-box-selected' : ''}`}
									key={reminderKey}
									onClick={() => handleCardClick(item)}
									style={{ cursor: 'pointer' }}
								>
									<div className="nz-node-list-delete">
										<div
											onClick={(event) => event.stopPropagation()}
											onKeyDown={(event) => event.stopPropagation()}
										>
											<ActionImage
												image={deleteImage}
												w="var(--node_height)"
												h="var(--node_height)"
												uniqueName={`${props.uniqueName}-delete-${index}`}
												actionCode="delete"
												disabled={false}
												handleMouse={() => handleDelete(item)}
											/>
										</div>
										<div className="nz-note-date">
											<Label
												uniqueName={`${props.uniqueName}-status-${index}`}
												label={statusLabel}
											/>
											{formattedDueDate ? (
												<span className="nz-reminder-badge-duedate" title={`Due Date: ${formattedDueDate}`}>
													Due: {formattedDueDate}
												</span>
											) : null}
										</div>
										<div className="nz-note-user">
											<Label
												uniqueName={`${props.uniqueName}-type-${index}`}
												label={formatReminderMetaLabel(item)}
											/>
										</div>
									</div>
									<div className="nz-info-div">
										{renderTodoIcon(item, index)}
										<div className="nz-nodes-text">
											<Label
												uniqueName={`${props.uniqueName}-text-${index}`}
												label={message}
											/>
										</div>
									</div>
								</div>
							);
						})}
					</div>
					<div className="nz-reminder-editor-section">
						<div className="nz-reminder-due-date-row">
							<DateControl
								id={`${props.uniqueName}-duedate`}
								name="dueDate"
								label="Due Date:"
								value={dueDate}
								min={minFutureDate}
								onChange={(val) => {
									const strVal = String(val ?? '');
									setDueDate(strVal);
									if (!isDateInFuture(strVal)) {
										setDateError('Due date must be in the future (after current date)');
									} else {
										setDateError('');
									}
								}}
							/>

							{selectedItem && (
								<button
									type="button"
									onClick={resetEditor}
									className="nz-reminder-cancel-edit-btn"
									title="clear"
								>
									Clear
								</button>
							)}

							{dateError && (
								<div className="nz-reminder-date-error">
									{dateError}
								</div>
							)}
						</div>

						{targetSummary && (
							<div className="nz-reminder-target-info">
								{targetSummary}
							</div>
						)}

						<div className="nz-notes-container">
							{noteDetailsState && (
								<Notes
									key={`${notesKey}-${selectedItem?.id ?? 'new'}`}
									{...noteDetailsState}
									allowAudio={false}
									allowVideo={false}
									sendTooltip={selectedItem ? 'Update Reminder' : 'Add Reminder'}
									sendNote={sendTodo}
									handleDelete={handleDeleteAttachment}
									placeholderMessage="Enter a New reminder here..."
								/>
							)}
						</div>
					</div>
				</div>
			</div>
			<YesNoFormContainer
				isOpen={deleteOpen}
				uniqueName={`${props.uniqueName}-delete`}
				message="Are you sure you want to delete this reminder?"
				showOkButton={false}
				handleYesButtonClick={handleConfirmDelete}
				handleNoButtonClick={() => {
					setDeleteOpen(false);
					setDeleteItem(null);
				}}
			/>
		</div>
	);
};

export { AddReminder };
export default AddReminder;
