
import React, { useRef, useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import Tree, { TreeNodeProps } from "rc-tree";
import { CaretRight24x24 } from "@n20a/libicon";
import { FnGetCssVariable } from "../../../appcontainer/allcommon/FnGetCssVariable";
import { IBaseTree } from '../../allinterface/tree/IBaseTree';
import { Image } from "../../basic/image/Image";
import { ITreeNode } from "../../allinterface/tree/ITreeControl";

const BaseTree = (baseTreeProps: IBaseTree) => {
    const isDraggingRef = useRef(false);
    const isDragDropMatchRef = useRef(false);
    const dragHoverKeyRef = useRef<string | null>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const propsRef = useRef(baseTreeProps);
    propsRef.current = baseTreeProps;
    const [containerHeight, setContainerHeight] = useState<number>(0);

    const nodeHeight = useMemo(() => {
        const raw = FnGetCssVariable('--node_height', '24px');
        const parsed = parseInt(raw, 10);
        return Number.isFinite(parsed) && parsed > 0 ? parsed : 24;
    }, []);

    useLayoutEffect(() => {
        if (!baseTreeProps.allowVirtual) return;
        const el = containerRef.current;
        if (!el) return;

        const updateHeight = () => {
            const h = el.clientHeight;
            if (h > 0) {
                setContainerHeight((prev) => (prev === h ? prev : h));
            }
        };
        updateHeight();

        const resizeObserver = new ResizeObserver((entries) => {
            for (const entry of entries) {
                const h = Math.floor(entry.contentRect.height);
                if (h > 0) {
                    setContainerHeight((prev) => (prev === h ? prev : h));
                }
            }
        });
        resizeObserver.observe(el);

        return () => {
            resizeObserver.disconnect();
        };
    }, [baseTreeProps.allowVirtual]);

    const { treeId } = baseTreeProps;

    // Cleanup drag state on unmount to prevent race conditions
    useEffect(() => {
        return () => {
            isDraggingRef.current = false;
            isDragDropMatchRef.current = false;
            dragHoverKeyRef.current = null;
        };
    }, []);

    const switcher = useCallback((obj: TreeNodeProps) => {
        if (obj.isLeaf) {
            return;
        }
        return (
            <div key={`${obj.eventKey}-caret-div`} className={obj.expanded
                ? `rc-cst-tree-node-expanded ${obj.className}`
                : "rc-cst-tree-node"}
                onMouseDown={(e) => {
                    e.preventDefault();
                }} style={{ cursor: 'pointer' }}>
                <Image
                    uniqueName={`${obj.eventKey}-caret`}
                    source={<CaretRight24x24
                        size={FnGetCssVariable('--node_height')}
                        fill='none'
                        strokeWidth={1} />}
                    w={"var(--node_height)"}
                />
            </div>
        );
    }, []);

    // Helper to reset drag state
    const resetDragState = useCallback(() => {
        dragHoverKeyRef.current = null;
        isDragDropMatchRef.current = false;
    }, []);

    // Helper to set drag state
    const setDragState = useCallback((key: string) => {
        isDragDropMatchRef.current = true;
        dragHoverKeyRef.current = key;
    }, []);

    // Handle external drag over
    const handleExternalDragOver = useCallback((event: React.DragEvent, canDropHere: boolean) => {
        const sourceTree = event.dataTransfer?.getData("sourceTree");
        const isExternalDrag = sourceTree !== treeId;

        if (!isExternalDrag) return; // Internal drag handled by rc-tree

        if (!event.dataTransfer) return;

        event.dataTransfer.dropEffect = canDropHere ? "move" : "none";

        if (canDropHere) {
            event.preventDefault();
            event.stopPropagation();
        }
    }, [treeId]);

    // Handle internal drag over
    const handleInternalDragOver = useCallback(({ event, node }: { event: React.DragEvent, node: any }) => {
        event.preventDefault();

        const target = event.target as HTMLElement;
        const treeNodeEl = target.closest('.rc-tree-treenode.drop-target') as HTMLElement;

        if (!treeNodeEl) {
            resetDragState();
            if (event.dataTransfer) {
                event.dataTransfer.dropEffect = "none";
            }
            return;
        }

        setDragState(node.key as string);
        if (event.dataTransfer) {
            event.dataTransfer.dropEffect = "move";
        }
    }, [resetDragState, setDragState]);

    // Render title with external drag/drop support - reference equality maintained
    const renderTitle = useCallback((node: any) => {
        const treeNode = node as ITreeNode;
        const currentProps = propsRef.current;
        const canDropHere = currentProps.canAcceptExternalDrop ? currentProps.canAcceptExternalDrop(treeNode) : false;

        return (
            <span
                style={{
                    display: "inline-block",
                    width: "100%",
                    padding: "2px 0",
                }}
                onDragOver={isDraggingRef.current ? undefined : (event) => handleExternalDragOver(event, canDropHere)}
                onDrop={(event) => {
                    const sourceTree = event.dataTransfer?.getData("sourceTree");

                    // ONLY external
                    if (sourceTree !== propsRef.current.treeId) {
                        if (!canDropHere) return;

                        event.preventDefault();
                        event.stopPropagation();

                        propsRef.current.handleExternalDrop?.(event, treeNode);
                    }

                    // internal handled by rc-tree
                }}
            >
                {treeNode.title}
            </span>
        );
    }, [handleExternalDragOver]);

        return (
            <div
                ref={containerRef}
                style={{
                    height: "100%",
                    width: "100%",
                    position: "relative",
                    overflow: baseTreeProps.allowVirtual ? "hidden" : "auto",
                    // paddingBottom: "var(--tree-scroll-padding, 40px)"
                }}
            >
                <Tree
                    tabIndex={1}
                    className={
                        `${baseTreeProps.className ? baseTreeProps.className : "ng-treeview-setting nz-setting-tree"}${baseTreeProps.allowVirtual ? " nz-virtual-tree" : ""}`
                    }
                onClick={baseTreeProps.handleNodeClick}
                onDoubleClick={baseTreeProps.handleNodeDoubleClick}
                onExpand={baseTreeProps.handleNodeExpand}
                showLine={true}
                checkable={baseTreeProps.allowCheckbox}
                treeData={baseTreeProps.treeData}
                ref={baseTreeProps.treeRef}
                multiple={baseTreeProps.allowMultiple}
                selectable={baseTreeProps.selectable}
                showIcon={baseTreeProps.allowIcon}
                defaultExpandAll={baseTreeProps.allowDefaultExpandAll}
                draggable={{
                    icon: false,
                    nodeDraggable: (node) =>
                        baseTreeProps.canAllowDragDrop(node as ITreeNode),
                }}
                onDrop={baseTreeProps.onDrop}
                titleRender={renderTitle}
                switcherIcon={switcher}
                dropIndicatorRender={(props) => {
                    const { dropPosition } = props;
                    const finalPosition = dropPosition < 0 ? -1 : 1;
                    if (!isDragDropMatchRef.current) {
                        return (<></>)
                    }
                    return (
                        <div
                            style={{
                                height: 1,
                                backgroundColor: "var(--drop-indicator-color, #115c31)",
                                position: "absolute",
                                left: 0,
                                right: 0,
                                top: finalPosition < 0 ? 0 : undefined,
                                bottom: finalPosition > 0 ? 0 : undefined,
                            }}
                        />
                    );
                }}
                itemHeight={baseTreeProps.allowVirtual ? nodeHeight : 24}
                height={baseTreeProps.allowVirtual ? (containerHeight > 0 ? containerHeight : (containerRef.current?.clientHeight || 500)) : undefined}
                virtual={Boolean(baseTreeProps.allowVirtual)}
                activeKey={isDraggingRef.current ? dragHoverKeyRef.current : (baseTreeProps.allowVirtual ? undefined : baseTreeProps.activeKey)}
                expandedKeys={baseTreeProps.expandedKeys}
                checkStrictly={baseTreeProps.allowCheckStrictly}
                onSelect={baseTreeProps.handleNodeSelect}
                onCheck={baseTreeProps.handleNodeCheck}
                checkedKeys={baseTreeProps.allowCheckStrictly ? baseTreeProps.strictlyCheckedKeys : baseTreeProps.checkedKeys}
                selectedKeys={baseTreeProps.selectedKeys}
                onRightClick={baseTreeProps.handleRightClick}
                onKeyDown={baseTreeProps.handleKeyDown}
                onActiveChange={
                    isDraggingRef.current ? undefined : baseTreeProps.onActiveChange
                }
                onDragStart={(info) => {
                    isDraggingRef.current = true;
                    baseTreeProps.handleDragStart?.(info);
                }}
                onDragOver={handleInternalDragOver}
                onDragEnd={(info) => {
                    isDraggingRef.current = false;
                    isDragDropMatchRef.current = false;
                    dragHoverKeyRef.current = null;
                    baseTreeProps.handleDragEnd?.(info);
                }}

                onBlur={(e) => {
                    e.preventDefault();
                }}
            ></Tree>
        </div>
    )
}
const MemoizedBaseTree = React.memo(BaseTree);
export { MemoizedBaseTree as BaseTree }

