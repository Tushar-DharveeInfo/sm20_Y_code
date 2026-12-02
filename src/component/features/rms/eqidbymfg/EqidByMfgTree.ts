import type { ITreeNode } from '../../../shared/allinterface/tree/ITreeControl';
import type { IEqidDoc, IMfgRecord } from '../../../shared/context/allinterface/IRms';
import Styles from '../../../shared/sidebar/rms/rmscollection/Style.json';

export function normalizeKey(key: string): string {
    return (key || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '_');
}

export function mfgNodeKey(mfgName: string): string {
    return `mfg__${normalizeKey(mfgName)}`;
}

export function prodlineNodeKey(mfgName: string, prodline: string): string {
    return `prodline__${normalizeKey(mfgName)}__${encodeURIComponent(prodline.trim())}`;
}

export function eqtypeNodeKey(mfgName: string, prodline: string, eqtype: string): string {
    return `eqtype__${normalizeKey(mfgName)}__${encodeURIComponent(prodline.trim())}__${encodeURIComponent(eqtype.trim())}`;
}

export function eqidNodeKey(mfgName: string, prodline: string, eqtype: string, eqid: string): string {
    return `eqid__${normalizeKey(mfgName)}__${encodeURIComponent(prodline.trim())}__${encodeURIComponent(eqtype.trim())}__${encodeURIComponent(eqid.trim())}`;
}

export function shapestyleNodeKey(eqid: string, styleId: string): string {
    return `shapestyle__${encodeURIComponent(eqid.trim())}__${encodeURIComponent(styleId.trim())}`;
}

export interface IShapeStyleItem {
    id: string;
    name: string;
    description: string;
    raw?: unknown;
}

/**
 * Extracts associated ShapeStyles from an EQID record.
 * Falls back to standard ShapeStyles if none are explicitly declared.
 */
export function extractShapeStylesForEqid(eqidRecord: any, eqid: string): IShapeStyleItem[] {
    const rawList =
        eqidRecord?.shapeStyles ??
        eqidRecord?.ShapeStyles ??
        eqidRecord?.shapeid ??
        eqidRecord?.ShapeID ??
        eqidRecord?.shapes ??
        eqidRecord?.shapestyles;

    if (Array.isArray(rawList) && rawList.length > 0) {
        return rawList.map((item, idx) => {
            if (typeof item === 'string') {
                const clean = item.trim();
                const matchedStyle = Styles.find(
                    (s) => clean.includes(s.StyleAcronym) || clean === s.Description || clean === s.Style
                );
                const desc = matchedStyle?.Description || clean;
                const orientation = clean.includes(':V') ? ' (Vertical)' : clean.includes(':H') ? ' (Horizontal)' : '';
                return {
                    id: clean,
                    name: `${desc}${orientation}`,
                    description: desc,
                    raw: item,
                };
            }
            if (item && typeof item === 'object') {
                const id = String(item.id || item.ShapeID || item.RecID || item.Style || `style_${idx + 1}`);
                const desc = String(item.Description || item.description || item.Name || item.name || id);
                return {
                    id,
                    name: desc,
                    description: desc,
                    raw: item,
                };
            }
            return {
                id: `style_${idx + 1}`,
                name: `ShapeStyle ${idx + 1}`,
                description: `ShapeStyle ${idx + 1}`,
                raw: item,
            };
        });
    }

    // Default 3 standard styles matching requirement diagram:
    // ShapeStyle 1, ShapeStyle 2, ShapeStyle 3
    const defaultStyles = Styles.slice(0, 3);
    return defaultStyles.map((s, idx) => ({
        id: `${eqid}${s.StyleAcronym}:H`,
        name: `ShapeStyle ${idx + 1} (${s.Description})`,
        description: s.Description,
        raw: s,
    }));
}

/**
 * Ensures we have a non-empty list of EQID records.
 * Returns empty array if no EQID documents exist.
 */
function ensureEqidRecords(rawRecords: IEqidDoc[]): IEqidDoc[] {
    if (Array.isArray(rawRecords) && rawRecords.length > 0) {
        return rawRecords;
    }
    return [];
}

export const ROOT_KEY = 'root-manufacturers';

/**
 * Builds the hierarchical tree structure:
 * Manufacturers (Root)
 *  └── Manufacturer (Mfg)
 *       └── Product Line (ProdLine)
 *            └── Equipment Type (EqType)
 *                 └── EQID (nodeType: "EQID")
 *                      ├── ShapeStyle 1 (nodeType: "ShapeStyle")
 *                      ├── ShapeStyle 2 (nodeType: "ShapeStyle")
 *                      └── ShapeStyle 3 (nodeType: "ShapeStyle")
 */
export function buildEqidByMfgTree(
    rawEqidRecords: IEqidDoc[],
    mfgRecords?: IMfgRecord[]
): ITreeNode[] {
    const eqidRecords = ensureEqidRecords(rawEqidRecords);
    if (!eqidRecords || eqidRecords.length === 0) {
        return [];
    }

    // Map: mfgName -> Map<prodline, Map<eqtype, IEqidDoc[]>>
    const mfgMap = new Map<string, Map<string, Map<string, IEqidDoc[]>>>();
    const mfgRecordLookup = new Map<string, IMfgRecord>();

    if (mfgRecords && mfgRecords.length > 0) {
        for (const m of mfgRecords) {
            if (m.mfgname) mfgRecordLookup.set(m.mfgname.trim().toLowerCase(), m);
            if (m.mfgkey) mfgRecordLookup.set(m.mfgkey.trim().toLowerCase(), m);
        }
    }

    const canonicalMfgMap = new Map<string, string>();
    const canonicalProdlineMap = new Map<string, Map<string, string>>();
    const canonicalEqtypeMap = new Map<string, Map<string, string>>();

    for (let i = 0; i < eqidRecords.length; i++) {
        const record = eqidRecords[i];
        const rawMfg = String(
            record.Manufacturer || (record as any).mfg || (record as any).mfgname || (record as any).Mfg || (record as any).Acronym || 'Generic'
        ).trim() || 'Generic';
        const mfgNorm = normalizeKey(rawMfg);
        let mfg = canonicalMfgMap.get(mfgNorm);
        if (!mfg) {
            mfg = rawMfg;
            canonicalMfgMap.set(mfgNorm, mfg);
        }

        const rawProd = String(
            (record as any).ProdLine || (record as any).prodline || record.MfgProdLine || (record as any).ProductLine || (record as any).productline || 'General'
        ).trim() || 'General';
        if (!canonicalProdlineMap.has(mfgNorm)) {
            canonicalProdlineMap.set(mfgNorm, new Map());
        }
        const mfgProdMap = canonicalProdlineMap.get(mfgNorm)!;
        const prodNorm = normalizeKey(rawProd);
        let prodline = mfgProdMap.get(prodNorm);
        if (!prodline) {
            prodline = rawProd;
            mfgProdMap.set(prodNorm, prodline);
        }

        const rawEqType = String(
            record.Eqtype || record.MfgEqtype || (record as any).EqType || (record as any).eqtype || (record as any).EquipmentType || (record as any).equipmenttype || 'General'
        ).trim() || 'General';
        const eqtypeScope = `${mfgNorm}__${prodNorm}`;
        if (!canonicalEqtypeMap.has(eqtypeScope)) {
            canonicalEqtypeMap.set(eqtypeScope, new Map());
        }
        const mfgEqtypeMap = canonicalEqtypeMap.get(eqtypeScope)!;
        const eqtypeNorm = normalizeKey(rawEqType);
        let eqtype = mfgEqtypeMap.get(eqtypeNorm);
        if (!eqtype) {
            eqtype = rawEqType;
            mfgEqtypeMap.set(eqtypeNorm, eqtype);
        }

        const rawEqid = String(
            record.eqid || (record as any).EQID || (record as any).id || (record as any).ticketid || `EQID_${i + 1}`
        ).trim();
        const eqid = rawEqid || `EQID_${i + 1}`;

        if (!mfgMap.has(mfg)) {
            mfgMap.set(mfg, new Map());
        }
        const prodMap = mfgMap.get(mfg)!;

        if (!prodMap.has(prodline)) {
            prodMap.set(prodline, new Map());
        }
        const eqtypeMap = prodMap.get(prodline)!;

        if (!eqtypeMap.has(eqtype)) {
            eqtypeMap.set(eqtype, []);
        }
        const eqidList = eqtypeMap.get(eqtype)!;

        // Deduplicate EQIDs within the same EqType
        const existingIdx = eqidList.findIndex(
            (e) => String(e.eqid || (e as any).EQID || '').trim().toLowerCase() === eqid.toLowerCase()
        );
        if (existingIdx >= 0) {
            eqidList[existingIdx] = { ...eqidList[existingIdx], ...record };
        } else {
            eqidList.push({ ...record, eqid: eqid, EQID: eqid } as any);
        }
    }

    // Build the hierarchical tree nodes
    const sortedMfgNames = Array.from(mfgMap.keys()).sort((a, b) => a.localeCompare(b));
    const mfgNodes: ITreeNode[] = [];

    for (const mfg of sortedMfgNames) {
        const mfgKey = mfgNodeKey(mfg);
        const prodMap = mfgMap.get(mfg)!;
        const sortedProdlines = Array.from(prodMap.keys()).sort((a, b) => a.localeCompare(b));
        const prodLineNodes: ITreeNode[] = [];

        let totalEqtypesForMfg = 0;
        let totalEqidsForMfg = 0;

        for (const prodline of sortedProdlines) {
            const prodLineKey = prodlineNodeKey(mfg, prodline);
            const eqtypeMap = prodMap.get(prodline)!;
            const sortedEqtypes = Array.from(eqtypeMap.keys()).sort((a, b) => a.localeCompare(b));
            const eqTypeNodes: ITreeNode[] = [];

            totalEqtypesForMfg += sortedEqtypes.length;
            let totalEqidsForProdline = 0;

            for (const eqtype of sortedEqtypes) {
                const eqTypeKey = eqtypeNodeKey(mfg, prodline, eqtype);
                const eqidList = eqtypeMap.get(eqtype)!;
                const sortedEqids = [...eqidList].sort((a, b) =>
                    String(a.eqid || (a as any).EQID || '').localeCompare(String(b.eqid || (b as any).EQID || ''))
                );
                const eqidNodes: ITreeNode[] = [];

                totalEqidsForProdline += sortedEqids.length;
                totalEqidsForMfg += sortedEqids.length;

                for (const eqidRecord of sortedEqids) {
                    const eqid = String(eqidRecord.eqid || (eqidRecord as any).EQID || '').trim();
                    const eKey = eqidNodeKey(mfg, prodline, eqtype, eqid);

                    const prodno = String((eqidRecord as any).prodno || (eqidRecord as any).ProdNo || eqidRecord.MfgProdNo || '').trim();
                    const ticketid = String(eqidRecord.ticketid || eqid).trim();

                    // Under each EQID node, display its associated ShapeStyles with nodeType: "ShapeStyle"
                    const shapeStyles = extractShapeStylesForEqid(eqidRecord, eqid);
                    const shapeStyleNodes: ITreeNode[] = shapeStyles.map((style) => {
                        const styleKey = shapestyleNodeKey(eqid, style.id);
                        return {
                            key: styleKey,
                            NodeEntID: style.id,
                            stepNo: 0,
                            parentEntID: eKey,
                            Description: style.description,
                            title: style.name,
                            children: [],
                            treetype: 'ShapeStyle',
                            Name: style.name,
                            Type: 'ShapeStyle',
                            icon: null,
                            HasChildren: 0,
                            TableLabel: style.name,
                            NodeType: 'ShapeStyle',
                            nodeType: 'ShapeStyle',
                            NodeEntityname: 'ShapeStyle',
                            isLeaf: true,
                            eqid: eqid,
                            EQID: eqid,
                            ticketid: ticketid,
                            prodno: prodno,
                            mfgName: mfg,
                            prodline: prodline,
                            eqtype: eqtype,
                            shapeId: style.id,
                            ShapeID: style.id,
                            styleId: style.id,
                            shapeStyleData: {
                                eqid,
                                styleName: style.name,
                                styleId: style.id,
                                description: style.description,
                                raw: style.raw,
                            },
                        };
                    });

                    // Set nodeType: "EQID" for EQID nodes
                    const eqidTitle = prodno ? `${eqid} (${prodno})` : eqid;
                    eqidNodes.push({
                        ...eqidRecord,
                        key: eKey,
                        NodeEntID: eqid,
                        stepNo: 0,
                        parentEntID: eqTypeKey,
                        Description: String(eqidRecord.MfgDesc || (eqidRecord as any).Description || (eqidRecord as any).moreinfo || ''),
                        title: eqidTitle,
                        children: shapeStyleNodes,
                        treetype: 'EQID',
                        Name: eqid,
                        Type: 'EQID',
                        icon: null,
                        HasChildren: shapeStyleNodes.length,
                        TableLabel: eqidTitle,
                        NodeType: 'EQID',
                        nodeType: 'EQID',
                        NodeEntityname: 'EQID',
                        isLeaf: shapeStyleNodes.length === 0,
                        eqid: eqid,
                        EQID: eqid,
                        ticketid: ticketid,
                        prodno: prodno,
                        ProdNo: prodno,
                        mfg: mfg,
                        Manufacturer: mfg,
                        prodline: prodline,
                        ProdLine: prodline,
                        eqtype: eqtype,
                        EqType: eqtype,
                        eqidRecord: eqidRecord,
                        mfgName: mfg,
                    });
                }

                eqTypeNodes.push({
                    key: eqTypeKey,
                    NodeEntID: eqTypeKey,
                    stepNo: 0,
                    parentEntID: prodLineKey,
                    Description: eqtype,
                    title: `${eqtype} (${eqidNodes.length})`,
                    children: eqidNodes,
                    treetype: 'EqType',
                    Name: eqtype,
                    Type: 'EqType',
                    icon: null,
                    HasChildren: eqidNodes.length,
                    TableLabel: eqtype,
                    NodeType: 'EqType',
                    nodeType: 'EqType',
                    NodeEntityname: 'EqType',
                    mfgName: mfg,
                    prodline: prodline,
                    eqtype: eqtype,
                    totalEqids: eqidNodes.length,
                    isLeaf: eqidNodes.length === 0,
                });
            }

            prodLineNodes.push({
                key: prodLineKey,
                NodeEntID: prodLineKey,
                stepNo: 0,
                parentEntID: mfgKey,
                Description: prodline,
                title: `${prodline} (${eqTypeNodes.length})`,
                children: eqTypeNodes,
                treetype: 'ProdLine',
                Name: prodline,
                Type: 'ProdLine',
                icon: null,
                HasChildren: eqTypeNodes.length,
                TableLabel: prodline,
                NodeType: 'ProdLine',
                nodeType: 'ProdLine',
                NodeEntityname: 'ProdLine',
                mfgName: mfg,
                prodline: prodline,
                totalEqtypes: eqTypeNodes.length,
                totalEqids: totalEqidsForProdline,
                isLeaf: eqTypeNodes.length === 0,
            });
        }

        const matchedRecord = mfgRecordLookup.get(mfg.toLowerCase());
        const acronym = matchedRecord?.mfgkey || mfg.substring(0, 4).toUpperCase();

        mfgNodes.push({
            key: mfgKey,
            NodeEntID: mfgKey,
            stepNo: 0,
            parentEntID: ROOT_KEY,
            Description: mfg,
            title: `${mfg} (${prodLineNodes.length})`,
            children: prodLineNodes,
            treetype: 'Mfg',
            Name: mfg,
            Type: 'Mfg',
            icon: null,
            HasChildren: prodLineNodes.length,
            TableLabel: mfg,
            NodeType: 'Mfg',
            nodeType: 'Mfg',
            NodeEntityname: 'Mfg',
            mfgName: mfg,
            acronym: acronym,
            mfgRecord: matchedRecord,
            totalProdlines: prodLineNodes.length,
            totalEqtypes: totalEqtypesForMfg,
            totalEqids: totalEqidsForMfg,
            isLeaf: prodLineNodes.length === 0,
        });
    }

    if (mfgNodes.length === 0) {
        return [];
    }

    const rootNode: ITreeNode = {
        key: ROOT_KEY,
        NodeEntID: ROOT_KEY,
        stepNo: 0,
        parentEntID: null,
        Description: 'Manufacturers',
        title: `Manufacturers (${mfgNodes.length})`,
        children: mfgNodes,
        treetype: 'Root',
        Name: `Manufacturers (${mfgNodes.length})`,
        Type: 'Root',
        icon: null,
        HasChildren: mfgNodes.length,
        TableLabel: `Manufacturers (${mfgNodes.length})`,
        NodeType: 'Root',
        nodeType: 'Root',
        NodeEntityname: 'Root',
        isLeaf: mfgNodes.length === 0,
    };

    return [rootNode];
}
