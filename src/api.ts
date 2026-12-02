function token(): string {
    return String((window as any).siyuan?.config?.api?.token || "");
}

export async function apiPost<T = any>(path: string, payload: Record<string, any> = {}): Promise<T> {
    const response = await fetch(`/api${path.startsWith("/") ? "" : "/"}${path}`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            ...(token() ? {Authorization: `Token ${token()}`} : {}),
        },
        body: JSON.stringify(payload),
    });
    const json = await response.json();
    if (json.code !== 0) {
        throw new Error(`${path} failed: code=${json.code} msg=${json.msg}`);
    }
    return json.data as T;
}

export async function querySql<T = any>(stmt: string): Promise<T[]> {
    const data = await apiPost<any>("/query/sql", {stmt});
    // /api/query/sql returns data as the rows array; tolerate an extra {data:...} wrapper.
    return Array.isArray(data) ? data : (data?.data || []);
}

export async function getBlockDom(id: string): Promise<string> {
    const data = await apiPost<any>("/block/getBlockDOM", {id});
    return data?.dom || data?.data?.dom || "";
}

export async function updateBlockDom(id: string, dom: string): Promise<void> {
    await apiPost("/block/updateBlock", {id, dataType: "dom", data: dom});
}

export async function updateBlockMarkdown(id: string, markdown: string): Promise<void> {
    await apiPost("/block/updateBlock", {id, dataType: "markdown", data: markdown});
}

export async function deleteBlock(id: string): Promise<void> {
    await apiPost("/block/deleteBlock", {id});
}

export interface InsertedBlockIds {
    ids: string[];
    transaction: any;
}

function insertedIds(operations: any): string[] {
    const ids: string[] = [];
    const transactions = Array.isArray(operations) ? operations : [operations];
    for (const transaction of transactions) {
        for (const op of transaction?.doOperations || []) {
            if (op?.action === "insert" && op?.id) {
                ids.push(String(op.id));
            }
        }
    }
    return ids;
}

export async function insertBlockAfter(previousID: string, markdown: string): Promise<InsertedBlockIds> {
    const data = await apiPost("/block/insertBlock", {dataType: "markdown", data: markdown, previousID});
    return {ids: insertedIds(data), transaction: data};
}

export async function appendMarkdown(parentID: string, markdown: string): Promise<InsertedBlockIds> {
    const data = await apiPost("/block/appendBlock", {dataType: "markdown", data: markdown, parentID});
    return {ids: insertedIds(data), transaction: data};
}

export async function prependMarkdown(parentID: string, markdown: string): Promise<InsertedBlockIds> {
    const data = await apiPost("/block/prependBlock", {dataType: "markdown", data: markdown, parentID});
    return {ids: insertedIds(data), transaction: data};
}

export async function createDocWithMd(notebook: string, path: string, markdown: string): Promise<string> {
    const data = await apiPost<any>("/filetree/createDocWithMd", {notebook, path, markdown});
    return String(data?.id || data || "");
}

export async function setBlockAttrs(id: string, attrs: Record<string, string>): Promise<void> {
    await apiPost("/attr/setBlockAttrs", {id, attrs});
}

export async function getBlockAttrs(id: string): Promise<Record<string, string>> {
    const data = await apiPost<any>("/attr/getBlockAttrs", {id});
    return (data?.attrs || data) as Record<string, string>;
}

export async function checkBlockExist(id: string): Promise<boolean> {
    try {
        const data = await apiPost<any>("/block/checkBlockExist", {id});
        return Boolean(data?.exist ?? data);
    } catch {
        return false;
    }
}

export async function removeDocByID(id: string): Promise<void> {
    await apiPost("/filetree/removeDocByID", {id});
}

export interface NotebookInfo {id: string; name: string; closed?: boolean;}

export async function listNotebooks(): Promise<NotebookInfo[]> {
    const data = await apiPost<any>("/notebook/lsNotebooks", {});
    return Array.isArray(data?.notebooks) ? data.notebooks : [];
}

export async function getChildBlocks(id: string): Promise<any[]> {
    const data = await apiPost<any>("/block/getChildBlocks", {id});
    return Array.isArray(data) ? data : (Array.isArray(data?.data) ? data.data : []);
}

export async function getBlockKramdown(id: string): Promise<string> {
    const data = await apiPost<any>("/block/getBlockKramdown", {id});
    return data?.kramdown || data?.data?.kramdown || "";
}

// ---- databases (attribute views) -------------------------------------------------------
// The kernel exposes no "create database" endpoint, so these helpers only operate on a
// database the user created by hand. `blockId` is the database block; its avID must be read
// from the block's kramdown (`data-av-id`), because renderAttributeView needs both.

export interface AttrViewField {
    id: string;
    name: string;
    type: string;
}

export interface AttrViewRow {
    id: string;
    cells: Record<string, any>;
}

export interface AttrViewSnapshot {
    avId: string;
    fields: AttrViewField[];
    rows: AttrViewRow[];
}

/** Read the avID that a database block embeds, e.g. `data-av-id="202401...-abc1234"`. */
export async function getAttrViewId(blockId: string): Promise<string> {
    const kramdown = await getBlockKramdown(blockId);
    const match = /data-av-id="([^"]+)"/.exec(kramdown);
    return match ? match[1] : "";
}

/** Read a database block's columns and rows (first page is plenty for a collect target). */
export async function getAttrView(blockId: string, pageSize = 500): Promise<AttrViewSnapshot> {
    const avId = await getAttrViewId(blockId);
    if (!avId) throw new Error("block is not a database");
    const data = await apiPost<any>("/av/renderAttributeView", {
        id: avId,
        blockID: blockId,
        viewID: "",
        page: 1,
        pageSize,
        query: "",
        groupPaging: {},
        targetItemID: "",
        targetGroupID: "",
        createIfNotExist: false,
        ignoreRows: false,
        deferHTTPTemplates: false,
    });
    const view = data?.view || {};
    const fields: AttrViewField[] = (view.columns || []).map((column: any) => ({
        id: column.id,
        name: column.name || "",
        type: column.type || "",
    }));
    const rows: AttrViewRow[] = (view.rows || []).map((row: any) => {
        const cells: Record<string, any> = {};
        for (const cell of row.cells || []) {
            cells[cell.id] = cell.value;
        }
        return {id: row.id, cells};
    });
    return {avId, fields, rows};
}

/** Append a detached row (it only exists inside the database). */
export async function addAttrViewBlock(avId: string, blockId: string, content: string): Promise<void> {
    await apiPost("/av/addAttributeViewBlocks", {
        avID: avId,
        blockID: blockId,
        viewID: "",
        groupID: "",
        previousID: "",
        srcs: [{id: `pz${Date.now()}`, isDetached: true, content}],
        ignoreDefaultFill: false,
    });
}

/** Set one cell. The value shape depends on the column type. */
export async function setAttrViewBlockAttr(
    avId: string,
    blockId: string,
    itemId: string,
    keyId: string,
    value: Record<string, any>,
): Promise<void> {
    await apiPost("/av/setAttributeViewBlockAttr", {
        avID: avId,
        blockID: blockId,
        keyID: keyId,
        itemID: itemId,
        value,
        ignoreDefaultFill: false,
    });
}

/** Generate a SiYuan node id (14-digit timestamp + 7 alphanumeric), as keyID requires. */
export function newNodeId(): string {
    const now = new Date();
    const pad = (value: number, size = 2) => String(value).padStart(size, "0");
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`
        + `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
    let suffix = "";
    for (let i = 0; i < 7; i += 1) suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
    return `${stamp}-${suffix}`;
}

/**
 * Add a column to a database. `keyID` must look like a SiYuan node id, and the primary column
 * (`block`) cannot be added this way.
 */
export async function addAttrViewKey(
    avId: string,
    keyName: string,
    keyType: string,
    previousKeyID = "",
): Promise<void> {
    await apiPost("/av/addAttributeViewKey", {
        avID: avId,
        keyID: newNodeId(),
        keyName,
        keyType,
        keyIcon: "",
        previousKeyID,
    });
}
