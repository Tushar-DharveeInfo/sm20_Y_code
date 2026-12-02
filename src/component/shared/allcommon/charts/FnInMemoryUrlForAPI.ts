// -------------------------------------------------------------
// JsonApi payload (sm20 - resolved via getChartOrReportDataset)
// -------------------------------------------------------------
// await FnInMemoryUrlForAPI(
//     {
//         source: "JsonApi",
//         payload: {
//             name: "fn_Chart_SM_Count",
//             id: "datatable-1",
//         },
//     },
//     statusBarContext,
//     sessionContext,
//     { ...datasets, userBid: authSession?.bid ?? undefined },
//     apiProfiles,
//     false,
//     selectedNodeContext
// );

import { ISession, ISessionContextProps } from "../../context/allinterface/ISession";
import { IStatusBar } from "../../context/allinterface/IStatusBar";
import { ISelectedNode } from "../../context/allinterface/ISelectedNode";
import { ISmDatasetCache } from "../../context/allinterface/ISmData";
import { getChartOrReportDataset, IApiEndpointProfile } from "../dataset/apiFn";

export type TDatasetContext = ISmDatasetCache & { userBid?: string };

export interface IMemoryUrlItem {
    key: string;
    memoryUrl: string;
}

export type PayloadValue =
    | string
    | number
    | boolean
    | null
    | undefined
    | IPayloadObject
    | PayloadValue[];

export interface IPayloadObject {
    [key: string]: PayloadValue;
}

export interface IJsonApiConfig {
    source: "JsonApi" | string;
    url?: string;
    payload?: {
        name?: string;
        apiPayload?: unknown;
        id?: string;
        [key: string]: unknown;
    };
}

/**
 * Convert JSON -> Blob -> In-Memory URL
 */
const FnJsonToInMemoryUrl = (jsonData: unknown): string => {
    try {
        const jsonString = JSON.stringify(jsonData, null, 2);
        const blob = new Blob([jsonString], {
            type: "application/json",
        });
        return URL.createObjectURL(blob);
    } catch (error) {
        console.error("Error converting JSON to in-memory URL:", error);
        return "";
    }
};

/**
 * Builds a centered error message SVG and returns it as an in-memory (blob:) URL.
 */
const FnCreateFailedMemoryUrl = (name: string): string => {
    try {
        const displayName = String(name ?? "").trim() || "unknown";
        const escapedName = displayName
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");

        const width = 1800;
        const height = 900;
        const fontSize = 56;
        const lineHeight = 72;
        const maxCharsPerLine = 42;
        const fullMessage = `Not able to create memory url of ${escapedName}`;

        const lines: string[] = [];
        let remaining = fullMessage;
        while (remaining.length > maxCharsPerLine) {
            let breakAt = remaining.lastIndexOf(" ", maxCharsPerLine);
            if (breakAt <= 0) {
                breakAt = maxCharsPerLine;
            }
            lines.push(remaining.slice(0, breakAt).trim());
            remaining = remaining.slice(breakAt).trim();
        }
        if (remaining) {
            lines.push(remaining);
        }

        const startY = height / 2 - ((lines.length - 1) * lineHeight) / 2;
        const textLines = lines
            .map((line, index) => {
                const y = startY + index * lineHeight;
                return `<tspan x="${width / 2}" y="${y}">${line}</tspan>`;
            })
            .join("");

        const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="#ffffff"/>
  <text
    text-anchor="middle"
    dominant-baseline="middle"
    font-family="Arial, Helvetica, sans-serif"
    font-size="${fontSize}"
    font-weight="bold"
    fill="#000000"
  >${textLines}</text>
</svg>`;

        const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
        return URL.createObjectURL(blob);
    } catch (error) {
        console.error("FnCreateFailedMemoryUrl error:", error);
        return "";
    }
};

const updatePayloadFromSessionAndNodeProperty = (
    payload: IPayloadObject,
    sessionList: ISession[],
    selectedNodeContext?: ISelectedNode
): IPayloadObject => {
    const updatedPayload: IPayloadObject = {};

    try {
        const convertToCorrectType = (value: PayloadValue): PayloadValue => {
            if (typeof value !== "string") {
                return value;
            }

            const trimmed = value.trim().toLowerCase();

            if (trimmed === "true") {
                return true;
            }

            if (trimmed === "false") {
                return false;
            }

            if (trimmed === "") {
                return "";
            }

            if (!Number.isNaN(Number(trimmed)) && trimmed !== "") {
                return Number(trimmed);
            }

            return value;
        };

        const resolvePlaceholder = (val: string): PayloadValue => {
            try {
                const isPlaceholder = /^<[^<>?]+(\?)?>$/.test(val);

                if (!isPlaceholder) {
                    return convertToCorrectType(val);
                }

                const isOptional = val.includes("?>");
                const key = val.replace(/^<|[?>]*>$/g, "");

                const sessionItem = sessionList?.find(
                    (item) => item.VariableName === key
                );
                const sessionValue = sessionItem?.SessionValue;
                const nodeValue =
                    selectedNodeContext?.selectedNodeProperty?.[
                        key as keyof typeof selectedNodeContext.selectedNodeProperty
                    ];

                const resolved = sessionValue ?? nodeValue;

                if (resolved !== undefined) {
                    return convertToCorrectType(resolved as PayloadValue);
                }

                return isOptional ? undefined : "";
            } catch (error) {
                console.error("Error resolving placeholder:", val, error);
                return undefined;
            }
        };

        const processValue = (value: PayloadValue): PayloadValue => {
            try {
                if (Array.isArray(value)) {
                    return value
                        .map((item) => processValue(item))
                        .filter(
                            (item): item is Exclude<PayloadValue, undefined> =>
                                item !== undefined
                        );
                }

                if (value !== null && typeof value === "object") {
                    const result: IPayloadObject = {};

                    Object.keys(value).forEach((key) => {
                        const processed = processValue(value[key]);
                        if (processed !== undefined) {
                            result[key] = processed;
                        }
                    });

                    return result;
                }

                if (typeof value === "string") {
                    return resolvePlaceholder(value);
                }

                return convertToCorrectType(value);
            } catch (error) {
                console.error("Error processing payload value:", value, error);
                return undefined;
            }
        };

        Object.keys(payload).forEach((key) => {
            try {
                const normalizedKey = key.endsWith("?")
                    ? key.slice(0, -1)
                    : key;

                if (normalizedKey === "sessionId") {
                    return;
                }

                const processed = processValue(payload[key]);

                if (processed !== undefined) {
                    updatedPayload[normalizedKey] = processed;
                }
            } catch (error) {
                console.error(`Error processing key: ${key}`, error);
            }
        });
    } catch (error) {
        console.error(
            "Error in updatePayloadFromSessionAndNodeProperty:",
            error
        );
    }

    return updatedPayload;
};

const FnReplacePayloadValueWithSessionOrNodeData = (
    source: string,
    payload: Record<string, unknown>,
    sessionContext: ISessionContextProps,
    selectedNodeContext?: ISelectedNode
): Record<string, unknown> => {
    let apiPayload = payload;
    if (source === "JsonApi") {
        const originalId = payload.id;
        const resolvePayload = updatePayloadFromSessionAndNodeProperty(
            payload as IPayloadObject,
            sessionContext.SessionList,
            selectedNodeContext
        );
        apiPayload = {
            ...resolvePayload,
            ...(originalId !== undefined ? { id: String(originalId) } : {}),
        };
    }

    return apiPayload;
};

const FnInMemoryUrlForAPI = async (
    api: IJsonApiConfig,
    statusBarContext: IStatusBar,
    sessionContext: ISessionContextProps,
    datasetContext: TDatasetContext,
    apiProfiles: IApiEndpointProfile[] = [],
    isReturnCurrentURL?: boolean,
    selectedNodeContext?: ISelectedNode,
    existingRecords?: IMemoryUrlItem[]
): Promise<IMemoryUrlItem[] | string> => {
    try {
        const apiObject: IJsonApiConfig = {
            ...api,
            payload: api.payload ? { ...api.payload } : {},
        };
        statusBarContext.setIsLoading(true);

        if (apiObject.payload) {
            apiObject.payload = FnReplacePayloadValueWithSessionOrNodeData(
                apiObject.source,
                apiObject.payload,
                sessionContext,
                selectedNodeContext
            );
        }

        const finalResult: IMemoryUrlItem[] = [...(existingRecords ?? [])];
        let currentUrl = "";

        // -------------------------------------------------------------
        // JsonApi Source (resolved via getChartOrReportDataset:
        // uses API endpoint if found, otherwise falls back to apiFn)
        // -------------------------------------------------------------
        try {
            if (apiObject.source === "JsonApi") {
                const rawUrl = String(apiObject.url ?? "").trim();
                const rawName = String(apiObject.payload?.name ?? "").trim();
                const hasDirectApiUrl = Boolean(rawUrl) && !rawUrl.toLowerCase().startsWith("fn");

                const apiName = hasDirectApiUrl
                    ? rawName && !rawName.toLowerCase().startsWith("fn")
                        ? rawName
                        : rawUrl
                    : rawUrl || rawName;

                if (apiName) {
                    const effectiveApiProfiles: IApiEndpointProfile[] = [...apiProfiles];
                    if (hasDirectApiUrl) {
                        const inlinePayload =
                            apiObject.payload?.apiPayload &&
                            typeof apiObject.payload.apiPayload === "object" &&
                            !Array.isArray(apiObject.payload.apiPayload)
                                ? (apiObject.payload.apiPayload as Record<string, unknown>)
                                : (apiObject.payload as Record<string, unknown> | undefined);

                        effectiveApiProfiles.push({
                            apiname: apiName,
                            url: rawUrl,
                            payload: inlinePayload,
                        });
                    }

                    let response = await getChartOrReportDataset(
                        apiName,
                        effectiveApiProfiles,
                        datasetContext
                    );

                    // If an API lookup returned no data and a fn name is also present, fall back to fn
                    if (
                        (!Array.isArray(response) || response.length === 0) &&
                        rawName &&
                        rawName !== apiName &&
                        rawName.toLowerCase().startsWith("fn")
                    ) {
                        response = await getChartOrReportDataset(
                            rawName,
                            effectiveApiProfiles,
                            datasetContext
                        );
                    }

                    const url = FnJsonToInMemoryUrl(response);

                    currentUrl = url || FnCreateFailedMemoryUrl(apiObject.source);
                    finalResult.push({
                        key: String(apiObject.payload?.id ?? apiObject.payload?.name ?? apiName),
                        memoryUrl: currentUrl,
                    });
                } else {
                    throw new Error("MakeApiCallsForMemoryURL failed: API name not found");
                }
            }
        } catch (err) {
            console.error("JsonApi processing error:", err);
            throw err;
        }

        return isReturnCurrentURL ? currentUrl : finalResult;
    } catch (err) {
        console.error("FnInMemoryUrlForAPI fatal error:", err);
        throw err;
    } finally {
        statusBarContext.setIsLoading(false);
    }
};

export {
    FnInMemoryUrlForAPI,
    FnReplacePayloadValueWithSessionOrNodeData,
    FnJsonToInMemoryUrl,
    FnCreateFailedMemoryUrl,
};
