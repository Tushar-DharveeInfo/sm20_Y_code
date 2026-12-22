import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { OneToManyFormContainer } from "../../onetomanyformcontainer/OneToManyFormContainer";
import {
  getEQIDMenuConfig,
  type IEQIDMenuTableConfig,
  type IPortOrSlotRow,
} from "./EQIDPortsSlotsStaticData";
import { useRmsContext } from "../../../context/hooks/RmsHooks";
import { useSelectedNodeContext } from "../../../context/hooks/SelectedNodeHooks";
import { useMainAppContext } from "../../../context/hooks/MainAppHooks";
import { useSmDataContext } from "../../../context/hooks/SmDataHooks";
import { useStatusBarContext } from "../../../context/hooks/StatusBarHooks";
import { useFirestore, useActivities } from "@n20a/libfsdb";
import { FnLogActivity, formatActivityActor } from "../../../allcommon/basic/FnLogActivity";
import { ActivityLogMessages } from "../../../allcommon/basic/ActivityLogMessages";
import {
  deleteDataPort,
  deletePowerPort,
  setNetworkPorts,
  setPowerPorts,
  setRelatedEQID,
  setURLs,
} from "../../../../features/rms/reviewrmslibrary/rmsdevicelibrary/RmsDeviceLibraryApi";
import type { ITreeNode } from "../../../allinterface/tree/ITreeControl";

export interface IEQIDOneToManyContainerProps {
  ticket?: any;
  menuKey: string;
  selectedNode?: ITreeNode;
  featureId?: string;
  isReadOnly?: boolean;
}

function getLastValue(value: string): string {
  return (value || "").split("__").pop() || "";
}

/**
 * Sanitizes and normalizes row values to conform with INetworkPort and IPowerPort.
 */
function sanitizeRow(row: Record<string, unknown>, tableName: string, defaultShapeId?: string): IPortOrSlotRow {
  const isUrl = tableName.toLowerCase() === "urls" || tableName.toLowerCase() === "url";
  if (isUrl) {
    const urlVal = String(row.URL ?? row.Url ?? row.url ?? row.Name ?? "").trim();
    const rowId = String(row.RecID || `url_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`);
    return {
      RecID: rowId,
      URL: urlVal,
      Name: urlVal,
    } as IPortOrSlotRow;
  }

  const isEqidRelation =
    tableName.toLowerCase() === "eqidrelation" ||
    tableName.toLowerCase() === "eqidrelations" ||
    tableName.toLowerCase().includes("relation");
  if (isEqidRelation) {
    const relVal = String(
      row.EQIDRelation ?? row.eqidrelation ?? row.EqidRelation ?? row.Name ?? ""
    ).trim();
    const rowId = String(row.RecID || `rel_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`);
    return {
      RecID: rowId,
      EQIDRelation: relVal,
      Name: relVal,
    } as IPortOrSlotRow;
  }

  const shapeId = String(row.ShapeID || "").trim() || defaultShapeId || `${tableName.toUpperCase()}_${Date.now()}`;
  const rowId = String(row.RecID || `${tableName.toLowerCase()}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`);

  const sanitized: Record<string, unknown> = {
    ...row,
    RecID: rowId,
    ShapeID: shapeId,
    Name: String(row.Name || "").trim(),
  };

  if ("PortIndex" in row || tableName.toLowerCase().includes("port")) {
    const pIdx = Number(row.PortIndex);
    sanitized.PortIndex = isNaN(pIdx) ? 0 : pIdx;
  }

  if ("IsPortFiber" in row) {
    sanitized.IsPortFiber = row.IsPortFiber === true || row.IsPortFiber === "true";
  }

  if ("Gender" in row && row.Gender !== undefined) {
    sanitized.Gender = String(row.Gender);
  }

  if ("PortType" in row && row.PortType !== undefined) {
    sanitized.PortType = String(row.PortType);
  }

  return sanitized as IPortOrSlotRow;
}

export const EQIDOneToManyContainer: React.FC<IEQIDOneToManyContainerProps> = ({
  ticket,
  menuKey,
  selectedNode,
  featureId,
  isReadOnly = false,
}) => {
  const rmsContext = useRmsContext();
  const selectedNodeContext = useSelectedNodeContext();
  const mainAppContext = useMainAppContext();
  const smDataContext = useSmDataContext();
  const statusBarContext = useStatusBarContext();
  const firestore = useFirestore();

  // Resolve the active ticket from props or context
  const activeTicket =
    ticket ??
    (selectedNodeContext as any)?.selectedTicketCard ??
    (selectedNodeContext as any)?.SelectedTicketCard ??
    (rmsContext as any)?.selectedTicketCard ??
    (rmsContext as any)?.SelectedTicketCard;

  const ticketId = activeTicket?.ticketid || activeTicket?.id || "";
  const rawTicketEqid = String(
    activeTicket?.EQID || activeTicket?.eqid || ticketId || ""
  ).trim();
  const ticketEqid = getLastValue(rawTicketEqid) || rawTicketEqid;

  // Resolve target bid and user cid for activity logging
  const targetBid = useMemo(() => {
    return String(
      activeTicket?.bid ||
      selectedNode?.bid ||
      (selectedNode?.NodeType === "Business"
        ? selectedNode?.NodeEntID ?? selectedNode?.key
        : selectedNode?.parentEntID) ||
      mainAppContext?.authSession?.bid ||
      smDataContext?.selection?.bid ||
      ""
    ).trim();
  }, [
    activeTicket?.bid,
    selectedNode,
    mainAppContext?.authSession?.bid,
    smDataContext?.selection?.bid,
  ]);

  const userCid = useMemo(() => {
    return String(
      mainAppContext?.authSession?.cid ||
      mainAppContext?.authSession?.username ||
      activeTicket?.cid ||
      selectedNode?.cid ||
      smDataContext?.selection?.cid ||
      "User"
    ).trim();
  }, [
    mainAppContext?.authSession?.cid,
    mainAppContext?.authSession?.username,
    activeTicket?.cid,
    selectedNode?.cid,
    smDataContext?.selection?.cid,
  ]);

  const { createActivity } = useActivities(targetBid || "none");

  // 1. Ensure EQID dataset is loaded in RMS context if empty
  const hasLoadedEqidRef = useRef<boolean>(false);
  useEffect(() => {
    if (
      !hasLoadedEqidRef.current &&
      (!rmsContext?.eqid || rmsContext.eqid.length === 0) &&
      rmsContext?.loadEqid
    ) {
      hasLoadedEqidRef.current = true;
      void rmsContext.loadEqid();
    }
  }, [rmsContext?.loadEqid, rmsContext?.eqid?.length]);

  // Menu configuration based on active sub-menu key
  const menuConfig: IEQIDMenuTableConfig = useMemo(() => {
    return getEQIDMenuConfig(menuKey);
  }, [menuKey]);

  // 2. Direct document fetch fallback for instant retrieval from eqid collection
  const [directDoc, setDirectDoc] = useState<any>(null);

  useEffect(() => {
    let isMounted = true;
    const docKey = ticketEqid || rawTicketEqid || ticketId;
    if (!docKey || !firestore) return;

    const fetchDirect = async () => {
      try {
        const res = await firestore.getDocument({ pathSegments: ["eqid", docKey] });
        if (isMounted && res?.data) {
          setDirectDoc(res.data);
          if (rmsContext?.setEqid) {
            rmsContext.setEqid((prev: any[]) => {
              const list = prev ?? [];
              const exists = list.some(
                (e: any) =>
                  (e.ticketid && ticketId && e.ticketid === ticketId) ||
                  (e.eqid && (getLastValue(e.eqid) === docKey || e.eqid === docKey)) ||
                  (e.EQID && (getLastValue(e.EQID) === docKey || e.EQID === docKey))
              );
              if (!exists) {
                return [...list, res.data];
              }
              return list;
            });
          }
        }
      } catch (err) {
        console.warn(`Direct fetch eqid doc ${docKey} failed:`, err);
      }
    };

    void fetchDirect();
    return () => {
      isMounted = false;
    };
  }, [ticketEqid, rawTicketEqid, ticketId, firestore, rmsContext]);

  // Locate the EQID record for this ticket from RMS context or directDoc
  const currentEqidRecord = useMemo(() => {
    const list = rmsContext?.eqid ?? [];
    const found = list.find((e: any) => {
      const eEqid = String(e.eqid || e.EQID || e.id || "").trim();
      const eEqidLast = getLastValue(eEqid);
      return (
        (e.ticketid && ticketId && e.ticketid === ticketId) ||
        (ticketEqid && (eEqid === ticketEqid || eEqidLast === ticketEqid)) ||
        (rawTicketEqid && (eEqid === rawTicketEqid || eEqidLast === rawTicketEqid))
      );
    });

    if (found) {
      return found;
    }

    if (directDoc) {
      return directDoc;
    }

    return {
      bid: activeTicket?.bid ?? "",
      cid: activeTicket?.cid ?? "",
      ticketid: ticketId,
      eqid: ticketEqid || rawTicketEqid || ticketId,
      EQID: ticketEqid || rawTicketEqid || ticketId,
    };
  }, [rmsContext?.eqid, ticketId, ticketEqid, rawTicketEqid, activeTicket, directDoc]);

  const effectiveEqid = useMemo(() => {
    const raw = String(
      (currentEqidRecord as any)?.EQID ||
      (currentEqidRecord as any)?.eqid ||
      ticketEqid ||
      rawTicketEqid ||
      ticketId ||
      ""
    ).trim();
    return getLastValue(raw) || raw || "default";
  }, [currentEqidRecord, ticketEqid, rawTicketEqid, ticketId]);

  // Activity logger for Add, Edit, and Delete operations across Port/Slot menus
  const logOperation = useCallback(
    async (
      action: "added" | "updated" | "deleted",
      record: Record<string, unknown>
    ) => {
      try {
        const recordName = String(
          record.Name || record.EQIDRelation || record.URL || ""
        ).trim();
        const recordId = String(record.RecID || record.ShapeID || "").trim();
        const recordIdentifier =
          recordName && recordId && recordName !== recordId
            ? `"${recordName}" (${recordId})`
            : `"${recordName || recordId || "record"}"`;

        const actor = formatActivityActor(userCid, targetBid, {
          businesses: smDataContext?.datasets?.businesses,
          prospects: smDataContext?.datasets?.prospects,
          contacts: smDataContext?.datasets?.contacts,
          authSession: mainAppContext?.authSession,
        });
        const message = ActivityLogMessages.rms.eqidRelationAction({
          actor,
          action,
          tableLabel: menuConfig.tableLabel,
          recordIdentifier,
          eqid: effectiveEqid,
        });

        await FnLogActivity({
          bid: targetBid,
          cid: userCid,
          message,
          createActivity: targetBid ? createActivity : undefined,
          createActivityLog: mainAppContext?.createActivityLog,
          updateDataset: smDataContext?.updateDataset,
          currentActivities: smDataContext?.datasets?.activities,
        });
      } catch (err) {
        console.warn(`EQIDOneToManyContainer: Failed to log ${action} activity:`, err);
      }
    },
    [
      targetBid,
      userCid,
      mainAppContext?.authSession,
      menuConfig.tableLabel,
      effectiveEqid,
      createActivity,
      mainAppContext?.createActivityLog,
      smDataContext?.updateDataset,
      smDataContext?.datasets?.activities,
    ]
  );

  // 3. Real data: initialize from currentEqidRecord[fieldKey], default to empty list [] (no static dummy fallback)
  const initialRecords = useMemo((): IPortOrSlotRow[] => {
    const isRel = menuConfig.fieldKey === "EQIDRelation";
    const existing =
      (currentEqidRecord as any)?.[menuConfig.fieldKey] ??
      (isRel
        ? (currentEqidRecord as any)?.EQIDRelations ?? (currentEqidRecord as any)?.eqidrelation
        : undefined);
    if (Array.isArray(existing) && existing.length > 0) {
      return existing.map((item: any, idx: number) => {
        if (typeof item === "string") {
          if (isRel) {
            return {
              RecID: `rel_${idx + 1}`,
              EQIDRelation: item,
              Name: item,
            };
          }
          return {
            RecID: `url_${idx + 1}`,
            URL: item,
            Name: item,
          };
        }
        if (isRel) {
          const relVal = String(
            item.EQIDRelation ?? item.eqidrelation ?? item.EqidRelation ?? item.Name ?? ""
          ).trim();
          return {
            ...item,
            RecID: String(item.RecID || `rel_${idx + 1}`),
            EQIDRelation: relVal,
            Name: relVal,
          };
        }
        const isUrl = menuConfig.fieldKey === "Urls";
        if (isUrl) {
          const urlVal = String(item.URL ?? item.Url ?? item.url ?? item.Name ?? "").trim();
          return {
            ...item,
            RecID: String(item.RecID || `url_${idx + 1}`),
            URL: urlVal,
            Name: urlVal,
          };
        }
        return {
          ...item,
          RecID: String(item.RecID || item.ShapeID || `${menuConfig.tableName.toLowerCase()}_${idx + 1}`),
          ShapeID: String(item.ShapeID || item.RecID || `${menuConfig.tableName.toUpperCase()}_${idx + 1}`),
        };
      });
    }
    return [];
  }, [currentEqidRecord, menuConfig.fieldKey, menuConfig.tableName]);

  const [tableData, setTableData] = useState<IPortOrSlotRow[]>(initialRecords);
  const tableDataRef = useRef<IPortOrSlotRow[]>(initialRecords);

  useEffect(() => {
    setTableData(initialRecords);
    tableDataRef.current = initialRecords;
  }, [initialRecords]);

  // 4. Persist the updated port/slot list to Firestore eqid collection and RMS context
  const persistRecords = useCallback(
    async (updatedList: IPortOrSlotRow[]) => {
      const docId = effectiveEqid;
      if (!docId || docId === "default") {
        console.warn("EQIDOneToManyContainer: Cannot persist without a valid EQID docId.");
        return;
      }

      const cleanList = updatedList.map((row) => {
        if (menuConfig.fieldKey === "Urls") {
          const urlVal = String(row.URL ?? row.Url ?? row.url ?? row.Name ?? "").trim();
          return {
            RecID: (row.RecID as string) || `url_${Date.now()}`,
            URL: urlVal,
          };
        }
        if (menuConfig.fieldKey === "EQIDRelation") {
          const relVal = String(
            row.EQIDRelation ?? row.eqidrelation ?? row.EqidRelation ?? row.Name ?? ""
          ).trim();
          return {
            RecID: (row.RecID as string) || `rel_${Date.now()}`,
            EQIDRelation: relVal,
          };
        }
        const cleanItem: Record<string, unknown> = { ...row };
        if (!cleanItem.RecID && cleanItem.ShapeID) {
          cleanItem.RecID = cleanItem.ShapeID;
        }
        return cleanItem;
      });

      const payload: Record<string, unknown> = {
        ...(currentEqidRecord || {}),
        EQID: docId,
        eqid: docId,
        ticketid: ticketId || currentEqidRecord?.ticketid || "",
        bid: activeTicket?.bid || currentEqidRecord?.bid || "",
        cid: activeTicket?.cid || currentEqidRecord?.cid || "",
        [menuConfig.fieldKey]: cleanList,
        lastupdated: new Date().toISOString(),
      };

      try {
        if (menuConfig.fieldKey === "Urls") {
          const urlPayload = cleanList
            .map((item) => ({ URL: String((item as { URL?: string }).URL ?? "").trim() }))
            .filter((item) => item.URL.length > 0);
          const urlSpResult = await setURLs(docId, urlPayload);
          if (!urlSpResult.success) {
            throw new Error(urlSpResult.errorMsg || "Failed to save URLs.");
          }
        } else if (menuConfig.fieldKey === "NetworkPorts") {
          const networkPayload = cleanList.map((item) => {
            const row = item as Record<string, unknown>;
            const rawFiber = row.IsPortFiber ?? row.isFiber;
            const isFiber: 0 | 1 =
              rawFiber === true || rawFiber === 1 || String(rawFiber).trim().toLowerCase() === "true" || String(rawFiber).trim() === "1"
                ? 1
                : 0;
            return {
              ShapeID: String(row.ShapeID ?? "").trim(),
              PortName: String(row.Name ?? row.PortName ?? "").trim(),
              PortIndex: Number(row.PortIndex ?? 0) || 0,
              Gender: String(row.Gender ?? "").trim(),
              PortType: String(row.PortType ?? "").trim(),
              isFiber,
            };
          });
          const netSpResult = await setNetworkPorts(docId, networkPayload);
          if (!netSpResult.success) {
            throw new Error(netSpResult.errorMsg || "Failed to save network ports.");
          }
        } else if (menuConfig.fieldKey === "PowerPorts") {
          const powerPayload = cleanList.map((item) => {
            const row = item as Record<string, unknown>;
            return {
              ShapeID: String(row.ShapeID ?? "").trim(),
              PortName: String(row.Name ?? row.PortName ?? "").trim(),
              PortIndex: Number(row.PortIndex ?? 0) || 0,
              Gender: String(row.Gender ?? "").trim(),
            };
          });
          const pwrSpResult = await setPowerPorts(docId, powerPayload);
          if (!pwrSpResult.success) {
            throw new Error(pwrSpResult.errorMsg || "Failed to save power ports.");
          }
        } else if (menuConfig.fieldKey === "EQIDRelation") {
          for (const item of cleanList) {
            const row = item as Record<string, unknown>;
            const relatedEqid = String(row.EQIDRelation ?? row.eqidrelation ?? row.EqidRelation ?? row.Name ?? "").trim();
            if (!relatedEqid) continue;
            const relSpResult = await setRelatedEQID({
              EQID: docId,
              RelatedEQID: relatedEqid,
              RelationType: String(row.RelationType ?? "").trim(),
              Remarks: String(row.Remarks ?? "").trim(),
            });
            if (!relSpResult.success) {
              throw new Error(relSpResult.errorMsg || "Failed to save EQID relation.");
            }
          }
        }
      } catch (err) {
        console.error(`Failed to persist ${menuConfig.tableName}:`, err);
        throw err;
      }

      setDirectDoc((prev: any) => ({ ...(prev || {}), ...payload }));

      if (rmsContext?.setEqid) {
        rmsContext.setEqid((prev: any[]) => {
          const list = prev ?? [];
          const idx = list.findIndex((e: any) => {
            const eEqid = String(e.eqid || e.EQID || e.id || "").trim();
            const eEqidLast = getLastValue(eEqid);
            return (
              (e.ticketid && ticketId && e.ticketid === ticketId) ||
              (docId && (eEqid === docId || eEqidLast === docId))
            );
          });
          if (idx >= 0) {
            const next = [...list];
            next[idx] = { ...next[idx], ...payload };
            return next;
          }
          return [...list, payload];
        });
      }
    },
    [effectiveEqid, currentEqidRecord, ticketId, activeTicket, menuConfig, firestore, rmsContext]
  );

  // Resolve the selected ShapeStyle's ShapeID
  const selectedShapeId = useMemo(() => {
    return String(
      (selectedNode as any)?.ShapeID ||
      (selectedNode as any)?.shapeId ||
      (selectedNode as any)?.shapeStyleData?.styleId ||
      (selectedNode as any)?.styleId ||
      (activeTicket as any)?.ShapeID ||
      (activeTicket as any)?.shapeId ||
      (activeTicket as any)?.shapeStyleData?.styleId ||
      (activeTicket as any)?.styleId ||
      (selectedNodeContext?.selectedNode as any)?.ShapeID ||
      (selectedNodeContext?.selectedNode as any)?.shapeId ||
      (selectedNodeContext?.selectedNode as any)?.shapeStyleData?.styleId ||
      (selectedNodeContext?.selectedTicketCard as any)?.ShapeID ||
      (selectedNodeContext?.selectedTicketCard as any)?.shapeId ||
      ""
    ).trim();
  }, [selectedNode, activeTicket, selectedNodeContext?.selectedNode, selectedNodeContext?.selectedTicketCard]);

  const hasShapeIdColumn = useMemo(() => {
    return menuConfig.properties?.some((col) => col.PName === "ShapeID");
  }, [menuConfig.properties]);

  const updatedProfile = useMemo(() => {
    if (!hasShapeIdColumn || !selectedShapeId) {
      return undefined;
    }
    return {
      ShapeID: selectedShapeId,
      shapeId: selectedShapeId,
    };
  }, [hasShapeIdColumn, selectedShapeId]);

  // 5. Add / Update handler invoked by OneToManyFormContainer
  const handleSaveRecords = useCallback(
    async (recordToSave: Record<string, unknown>): Promise<Record<string, unknown>> => {
      statusBarContext?.setIsLoading?.(true);
      statusBarContext?.setLoadingLabel?.("Loading...");
      try {
        const sanitized = sanitizeRow(recordToSave, menuConfig.tableName, selectedShapeId);
        const existingRecId = String(recordToSave.RecID || sanitized.RecID || "").trim();

        const currentList = tableDataRef.current ?? [];
        const nextList = [...currentList];
        const matchIndex = recordToSave.RecID
          ? nextList.findIndex((r) => r.RecID && r.RecID === existingRecId)
          : -1;

        const isUpdate = matchIndex >= 0;

        if (isUpdate) {
          nextList[matchIndex] = sanitized;
        } else {
          nextList.push(sanitized);
        }

        await persistRecords(nextList);
        tableDataRef.current = nextList;
        setTableData(nextList);

        // Log Add or Edit operation
        await logOperation(isUpdate ? "updated" : "added", sanitized);

        return sanitized;
      } finally {
        statusBarContext?.setIsLoading?.(false);
        statusBarContext?.setLoadingLabel?.(undefined);
      }
    },
    [menuConfig.tableName, selectedShapeId, persistRecords, logOperation, statusBarContext]
  );

  // 6. Delete handler invoked by OneToManyFormContainer
  const handleDeleteRecord = useCallback(
    async (recordToDelete: Record<string, unknown>) => {
      statusBarContext?.setIsLoading?.(true);
      statusBarContext?.setLoadingLabel?.("Loading...");
      try {
        const deleteRecId = recordToDelete.RecID as string | undefined;
        const deleteUrl = recordToDelete.URL as string | undefined;
        const deleteRelation = (recordToDelete.EQIDRelation ?? recordToDelete.eqidrelation) as string | undefined;

        const currentList = tableDataRef.current ?? [];
        const nextList = currentList.filter((r) => {
          if (deleteRecId && r.RecID && r.RecID === deleteRecId) return false;
          if (deleteUrl && r.URL && r.URL === deleteUrl) return false;
          if (deleteRelation && r.EQIDRelation && r.EQIDRelation === deleteRelation) return false;
          return r !== recordToDelete;
        });

        if (menuConfig.fieldKey === "PowerPorts") {
          const shapeId = String(recordToDelete.ShapeID ?? "").trim();
          const powerPortName = String(
            recordToDelete.Name ?? recordToDelete.PortName ?? recordToDelete.PowerPortName ?? ""
          ).trim();
          const delRes = await deletePowerPort(shapeId, powerPortName);
          if (!delRes.success) {
            throw new Error(delRes.errorMsg || "Failed to delete power port.");
          }
        } else if (menuConfig.fieldKey === "NetworkPorts") {
          const shapeId = String(recordToDelete.ShapeID ?? "").trim();
          const dataPortName = String(
            recordToDelete.Name ?? recordToDelete.PortName ?? recordToDelete.DataPortName ?? ""
          ).trim();
          const delRes = await deleteDataPort(shapeId, dataPortName);
          if (!delRes.success) {
            throw new Error(delRes.errorMsg || "Failed to delete network port.");
          }
        } else {
          await persistRecords(nextList);
        }
        tableDataRef.current = nextList;
        setTableData(nextList);

        // Log Delete operation
        await logOperation("deleted", recordToDelete);
      } finally {
        statusBarContext?.setIsLoading?.(false);
        statusBarContext?.setLoadingLabel?.(undefined);
      }
    },
    [menuConfig.fieldKey, persistRecords, logOperation, statusBarContext]
  );

  // Synchronize internal state when grid updates without duplicate Firestore writes
  const handleDataChange = useCallback(
    (updated: Record<string, unknown>[]) => {
      const sanitizedList = updated as IPortOrSlotRow[];
      tableDataRef.current = sanitizedList;
      setTableData(sanitizedList);
    },
    []
  );

  const tableDefinition = useMemo(
    () => ({
      tableName: menuConfig.tableName,
      tableLabel: menuConfig.tableLabel,
      properties: menuConfig.properties,
    }),
    [menuConfig]
  );

  return (
    <div
      style={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      <OneToManyFormContainer
        key={`${menuConfig.tableName}-${effectiveEqid}-${selectedShapeId || "default"}`}
        uniqueName={`eqid-${menuConfig.tableName.toLowerCase()}-${effectiveEqid}`}
        containerName="EQIDSidebar"
        tableDefinition={tableDefinition}
        tableData={tableData}
        selectedNode={selectedNode}
        updatedProfile={updatedProfile}
        isAllowCustomHeader={false}
        hideHeaderSaveButton={true}
        hideSaveButton={true}
        featureId={featureId}
        isReadOnly={isReadOnly}
        handleSaveOneToManyRecords={handleSaveRecords}
        handleDeleteOneToManyRecord={handleDeleteRecord}
        onDataChange={handleDataChange}
      />
    </div>
  );
};

export default EQIDOneToManyContainer;
