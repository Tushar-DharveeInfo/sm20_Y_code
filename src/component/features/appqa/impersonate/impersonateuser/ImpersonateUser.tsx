import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { User24x24, Delegate24x24 } from '@n20a/libicon';
import { EditTextXControl } from '@n20a/libform';
import { FnGetCssVariable } from '../../../../appcontainer/allcommon/FnGetCssVariable';
import { useMainAppContext } from '../../../../shared/context/hooks/MainAppHooks';
import { useSmDataContext } from '../../../../shared/context/hooks/SmDataHooks';
import { formatActivityCid } from '../../../../shared/allcommon/basic/FnLogActivity';
import { ActivityLogMessages } from '../../../../shared/allcommon/basic/ActivityLogMessages';
import { CardLayout, ICardLayoutField } from '../../../../shared/cardlayout/CardLayout';
import { getNZUsers } from '../../../../shared/NZUsers';

import './ImpersonateUser.css';
import type { IUserAuthSession } from '../../../../shared/context/allinterface/IMainApp';
export interface IUserRecord {
    bid: string;
    cid: string;
    email: string;
    role?: string;
}

//getNZUsers endpoint provides a list of all users for the tenant: netzoom.

interface IAppqaImpersonateProps {
    uniqueName?: string;
    featureId?: string;
    headerText?: string;
    handleShowUserMessage?: (messageText: string, container?: HTMLDivElement) => void;
}

const formatNameFromEmail = (email: string): string => {
    if (!email) return 'User';
    const namePart = email.split('@')[0] ?? '';
    return (
        namePart
            .split(/[._-]/)
            .filter(Boolean)
            .map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase())
            .join(' ') || 'User'
    );
};

const ImpersonateUser: React.FC<IAppqaImpersonateProps> = (props) => {
    const [filterText, setFilterText] = useState('');
    const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
    const navigate = useNavigate();
    const mainAppContext = useMainAppContext();
    const smDataContext = useSmDataContext();

    // Map business IDs to business names from smDataContext
    const businessMap = useMemo(() => {
        const map = new Map<string, string>();
        const businesses = smDataContext?.datasets?.businesses ?? [];
        businesses.forEach((b: Record<string, any>) => {
            if (b?.bid && b?.bname) {
                map.set(String(b.bid).toLowerCase(), String(b.bname));
            }
        });
        return map;
    }, [smDataContext?.datasets?.businesses]);

    // Extract logged-in user identifiers to filter out
    const authSession = mainAppContext.authSession;
    const loginEmail = String(authSession?.email ?? '').toLowerCase().trim();
    const loginBid = String(authSession?.bid ?? '').toLowerCase().trim();
    const loginCid = String(authSession?.cid ?? '').toLowerCase().trim();

    const effectiveEmail = loginEmail;
    const effectiveBid = loginBid;
    const effectiveCid = loginCid;

    // Get candidate users from getNZUsers (real tenant users).
    // getNZUsers() is async, so it's fetched in an effect rather than computed in useMemo.
    const [usersSource, setUsersSource] = useState<IUserRecord[]>([]);
    const [loading, setLoading] = useState<boolean>(true);

    useEffect(() => {
        let isCancelled = false;
        setLoading(true);

        getNZUsers()
            .then((nzUsers) => {
                if (isCancelled) return;
                // TenantUser has no bid/cid (those are business/contact identifiers, not
                // auth user fields), so derive stable synthetic ones from uid for keying/display.
                const fromNZUsers: IUserRecord[] = nzUsers
                    .filter((u) => Boolean(u.email))
                    .map((u) => {
                        const rec = u as unknown as Record<string, unknown>;
                        const role = String(
                            u.toolboxRole ??
                            (u.customClaims as Record<string, unknown> | undefined)?.role ??
                            rec.role ??
                            ''
                        ).trim();
                        return {
                            bid: `nz_${u.uid}`,
                            cid: `nz_${u.uid}`,
                            email: String(u.email),
                            role,
                        };
                    });
                setUsersSource(fromNZUsers);
            })
            .catch((error) => {
                console.error('Failed to fetch NZ users:', error);
                if (!isCancelled) {
                    setUsersSource([]);
                }
            })
            .finally(() => {
                if (!isCancelled) {
                    setLoading(false);
                }
            });

        return () => {
            isCancelled = true;
        };
    }, []);

    // Filter out the logged-in user and admin users from candidate users
    const { filteredUsers, excludedCount, excludedAdminCount } = useMemo(() => {
        let count = 0;
        let adminCount = 0;
        const list = usersSource.filter((user) => {
            const uEmail = String(user.email ?? '').toLowerCase().trim();
            const uBid = String(user.bid ?? '').toLowerCase().trim();
            const uCid = String(user.cid ?? '').toLowerCase().trim();
            const uRole = String(user.role ?? '').toLowerCase().trim();

            if (uRole === 'admin') {
                adminCount++;
                return false;
            }
            if (effectiveEmail && uEmail === effectiveEmail) {
                count++;
                return false;
            }
            if (effectiveBid && effectiveCid && uBid === effectiveBid && uCid === effectiveCid) {
                count++;
                return false;
            }
            return true;
        });
        return { filteredUsers: list, excludedCount: count, excludedAdminCount: adminCount };
    }, [usersSource, effectiveEmail, effectiveBid, effectiveCid]);

    // Apply search/filter text from LibForm EditTextXControl
    const displayedUsers = useMemo(() => {
        const query = filterText.toLowerCase().trim();
        if (!query) return filteredUsers;
        return filteredUsers.filter((user) => {
            const name = formatNameFromEmail(user.email).toLowerCase();
            const email = String(user.email ?? '').toLowerCase();
            const bid = String(user.bid ?? '').toLowerCase();
            const cid = String(user.cid ?? '').toLowerCase();
            const company = (businessMap.get(bid) ?? '').toLowerCase();
            return (
                name.includes(query) ||
                email.includes(query) ||
                bid.includes(query) ||
                cid.includes(query) ||
                company.includes(query)
            );
        });
    }, [filteredUsers, filterText, businessMap]);

    const handleImpersonateUser = (user: IUserRecord) => {
        if (String(user.role ?? '').toLowerCase().trim() === 'admin') {
            props.handleShowUserMessage?.('Admin users cannot be impersonated.');
            return;
        }
        const displayName = formatNameFromEmail(user.email);
        const ImpersonatedUser = formatNameFromEmail(user.email);

        // Build impersonated authSession by spreading existing session and overriding user-specific fields
        const impersonatedSession: IUserAuthSession = {
            ...authSession,
            id: authSession?.id ?? '',
            username: authSession?.username ?? '',
            email: authSession?.email ?? '',
            displayName: authSession?.displayName ?? "",
            phoneNumber: authSession?.phoneNumber ?? null,
            authType: authSession?.authType ?? '',
            tenantNickname: authSession?.tenantNickname ?? null,
            bucketName: authSession?.bucketName ?? 'n20-bucket-01',
            baseFolder: authSession?.baseFolder ?? 'sm',
            ImpersonatedUser: ImpersonatedUser,
            ImpersonatedEmail: user.email,
            ImpersonatedDetails: {
                bid: user.bid,
                cid: user.cid,
                ImpersonatedUser: ImpersonatedUser,
                ImpersonatedEmail: user.email
            },
            bid: authSession?.bid,
            cid: authSession?.cid,
            isAuthenticated: true,
        };

        // Update authSession — triggers app-wide re-render
        mainAppContext.setAuthSession(impersonatedSession);

        const actor = formatActivityCid(
            authSession?.cid || authSession?.email || authSession?.displayName || 'User',
            authSession?.bid,
            { authSession, contacts: smDataContext?.datasets?.contacts }
        );
        void mainAppContext.createActivityLog?.(
            ActivityLogMessages.auth.impersonateStarted({
                actor,
                displayName,
                email: String(user.email ?? ''),
            })
        );

        props.handleShowUserMessage?.(
            `Impersonating ${displayName} (${user.email})`
        );

        // Close and navigate back
        if (window.history.length > 1) {
            window.history.back();
        } else {
            navigate('/');
        }
    };

    const buildUserCardFields = (
        user: IUserRecord,
        displayName: string,
        companyName?: string
    ): ICardLayoutField[] => {
        return [
            {
                Name: '',
                Value: displayName,
                Header: 1,
            },
            {
                Name: '',
                Value: '',
                Header: 2,
                ValueContent: (
                    <button
                        type="button"
                        className="nz-impersonate-card-btn"
                        title={`Impersonate as ${displayName}`}
                        onClick={(e) => {
                            e.stopPropagation();
                            handleImpersonateUser(user);
                        }}
                    >
                        <Delegate24x24 size="14px" fill="none" strokeWidth={1} />
                        <span>Impersonate</span>
                    </button>
                ),
            },
            {
                Name: 'Email',
                Value: user.email,
                Row: 'inline',
            },
            // {
            //     Name: 'BID',
            //     Value: companyName ? `${user.bid} (${companyName})` : user.bid,
            //     Row: 'inline',
            // },
            // {
            //     Name: 'CID',
            //     Value: user.cid,
            //     Row: 'inline',
            // },
        ];
    };

    return (
        <div className="nz-impersonate-container">
            {/* Header */}
            <div className="nz-impersonate-header">
                <div className="nz-impersonate-header-left">
                    <div className="nz-impersonate-header-icon">
                        <Delegate24x24
                            size={FnGetCssVariable('--image-size-2', '20px')}
                            fill="none"
                            strokeWidth={1}
                        />
                    </div>
                    <h2 id="impersonate-dialog-title" className="nz-impersonate-header-title">
                        {props.headerText || 'Impersonate'}
                    </h2>
                    <span className="nz-impersonate-header-badge">
                        {loading ? 'Loading...' : `${displayedUsers.length} ${displayedUsers.length === 1 ? 'user' : 'users'}`}
                    </span>
                    {!loading && excludedAdminCount > 0 && (
                        <span style={{ fontSize: '12px', opacity: 0.7 }}>
                            ({excludedAdminCount} admin {excludedAdminCount === 1 ? 'user' : 'users'} excluded)
                        </span>
                    )}
                </div>
            </div>

            {/* LibForm Search / Filter Bar (node style with filter icon) */}
            <div className="nz-impersonate-search-bar">
                <div className="nz-impersonate-search-wrapper">
                    <div className="nz-searchControl">
                        {/* <div className="nz-filter-icon" title="Filter users">
                                <Filter24x24
                                    size={FnGetCssVariable('--image-size-2', '20px')}
                                    fill="none"
                                    strokeWidth={1}
                                />
                            </div> */}
                        <div className="nz-search-control">
                            <EditTextXControl
                                name="impersonate-user-filter"
                                label=""
                                placeholder="Filter users..."
                                value={filterText}
                                onChange={(value) => setFilterText(String(value ?? ''))}
                            />
                        </div>
                    </div>
                </div>

            </div>

            {/* Body - Grid of User Cards using CardLayout */}
            <div className="nz-impersonate-body">
                {loading ? (
                    <div className="nz-impersonate-empty">
                        <User24x24 size="36px" fill="none" strokeWidth={1} />
                        <span>Loading users...</span>
                    </div>
                ) : displayedUsers.length === 0 ? (
                    <div className="nz-impersonate-empty">
                        <User24x24 size="36px" fill="none" strokeWidth={1} />
                        <span>
                            {filterText
                                ? `No users matching "${filterText}"`
                                : 'No non-admin users available to impersonate'}
                        </span>
                    </div>
                ) : (
                    <div
                        className="nz-impersonate-grid"
                        data-card-layout-list
                        role="listbox"
                        aria-label="Available users to impersonate"
                    >
                        {displayedUsers.map((user, index) => {
                            const displayName = formatNameFromEmail(user.email);
                            const companyName = businessMap.get(user.bid.toLowerCase());
                            const userKey = `${user.bid}-${user.cid}`;

                            return (
                                <CardLayout
                                    key={userKey || index}
                                    uniqueName={`${props.uniqueName ?? 'app-qa-impersonate'}-card-${userKey}`}
                                    className="nz-impersonate-card"
                                    data={user}
                                    fields={buildUserCardFields(user, displayName, companyName)}
                                    isSelected={selectedUserId === userKey}
                                    hideRightMouseMenu={true}
                                    onClick={(_event, _data) => {
                                        setSelectedUserId(userKey);
                                    }}
                                    ContentImage={{
                                        uniqueName: `user-avatar-${userKey}`,
                                        source: (
                                            <User24x24
                                                size={FnGetCssVariable('--image-size-2', '20px')}
                                                fill="none"
                                                strokeWidth={1}
                                            />
                                        ),
                                        w: 'var(--image-size-2)',
                                        h: 'var(--image-size-2)',
                                        type: 'svg',
                                        tooltip: displayName,
                                    }}
                                />
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
};

export { ImpersonateUser };
export default ImpersonateUser;
export type { IAppqaImpersonateProps };
