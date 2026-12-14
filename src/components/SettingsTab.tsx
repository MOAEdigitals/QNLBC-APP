import { SuccessIcon, DownloadIcon as Download, RefreshIcon as RefreshCw, CopyIcon as Copy } from './AnimatedIcons';
import { copyWithFeedback } from '../services/clipboard';
import { confirmAction, showAppMessage } from '../services/appDialogs';
import { SheetSelect } from './SheetSelect';
import { SongExport } from './SongExport';
import { NotificationSoundSettings } from './NotificationSoundSettings';
import BibleReminders from '../features/bible/BibleReminders';
import { CopyDiagnostics } from './CopyDiagnostics';
import { AdminAnnouncements } from './AdminAnnouncements';
import { DeletionHistory } from './DeletionHistory';
import { NotificationScheduleSettings } from './NotificationScheduleSettings';
import { DirectoryAccountSelect, DirectoryManagement } from './DirectoryManagement';
import { fetchDirectoryMembers, type DirectoryMember } from '../services/directory';
import { fetchMinistryRoles, fetchProfileRoleMap, setProfileRoles, type MinistryRole } from '../services/ministryRoles';
import { MinistryRolesManagement, RolePicker, RoleTags } from './MinistryRoles';
import { ACCESS_GROUPS, hasAccess, type AccessKey } from '../features/access/access';
import { CardActions } from './CardActions';
import { APP_FONTS, type AppFont } from '../utils/appFont';
import { useBackLayer } from '../hooks/useBackLayer';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState, useMemo } from 'react';
import { UserAccount, DatabaseStatusInfo } from '../types';
import {
  cleanupLegacyStorage,
  exportChurchDataJSON,
  importBatchLyricsTxt,
} from '../utils/storage';
import {
  saveSong as supabaseSaveSong,
  saveSetlist as supabaseSaveSetlist,
  saveBirthday as supabaseSaveBirthday,
  saveAnniversary as supabaseSaveAnniversary,
  saveVisitor as supabaseSaveVisitor,
  saveSpecialRecognition as supabaseSaveSpecialRecognition,
  saveSpecialNumber as supabaseSaveSpecialNumber,
  savePracticeEntry as supabaseSavePracticeEntry,
  saveChoirEntry as supabaseSaveChoirEntry,
  saveMinistrySavedNames as supabaseSaveMinistrySavedNames,
  setProfileRole,
  toggleProfileActive,
  updateUserProfile,
  updateMyAvatar,
  adminSetMemberAvatar,
  createManagedUser,
  updateManagedUser,
  issueManagedAccountCode,
  deleteManagedUser,
  fetchAllProfiles,
} from '../services/supabaseData';
import { compressImageToAvatar } from '../utils/imageUtils';
import { formatAccountAccess } from '../utils/accountCredentials';
import {
  Settings,
  Sun,
  Moon,
  UserCheck,
  Upload,
  LogOut,
  CheckCircle,
  AlertCircle,
  Users,
  Plus,
  Trash2,
  Database,
  FileText,
  Music,
  ChevronDown,
  Camera,
  Check,
  Key,
  Shield,
  Clock,
  Radio,
  ExternalLink,
  CheckCircle2,
  UserX,
  Pencil,
  X,
  Bell,
  Palette,
  Megaphone,
  AlarmClock,
  ChevronRight,
  ShieldCheck,
  History,
} from 'lucide-react';
import { MIGRATION_PROMPT_TEXT } from '../data/migrationPrompt';
import { exportChurchArchive } from '../services/backup';

interface SettingsTabProps {
  onSectionOpenChange?: (open: boolean) => void;
  /** Section to show first, such as 'account' from the Profile page's Edit profile. */
  initialSection?: string | null;
  /** Opened straight into initialSection (Profile's Edit profile): leaving it returns to Profile. */
  onLeaveStartSection?: () => void;
  currentUser: UserAccount;
  onUpdateCurrentUser: (user: UserAccount) => void;
  users: UserAccount[];
  onUpdateUsers: (users: UserAccount[]) => void;
  savedNames?: string[];
  onDirectoryChanged?: (members: DirectoryMember[]) => void;
  onUpdateSavedNames?: (names: string[]) => void | Promise<void>;
  theme: 'light' | 'dark';
  appFont: AppFont;
  onChangeAppFont: (font: AppFont) => void;
  onToggleTheme: () => void;
  onSignOut: () => void;
  onDataReset: () => void;
  databaseStatus?: DatabaseStatusInfo;
  firestoreStatus?: any;
  onOpenDatabaseStatusModal?: () => void;
  onOpenFirestoreStatusModal?: () => void;
  collapseSignal?: number;
  appData?: {
    songs: any[];
    setlists: any[];
    birthdays: any[];
    anniversaries: any[];
    visitors: any[];
    specialNumbers: any[];
    practiceEntries?: any[];
    choirEntries?: any[];
    savedNames: string[];
    welcomeSongs?: string[];
  };
}

export const SettingsTab: React.FC<SettingsTabProps> = ({
  onSectionOpenChange,
  initialSection = null,
  onLeaveStartSection,
  currentUser,
  onUpdateCurrentUser,
  users,
  onUpdateUsers,
  savedNames: propSavedNames = [],
  onDirectoryChanged,
  onUpdateSavedNames,
  theme,
  appFont,
  onChangeAppFont,
  onToggleTheme,
  onSignOut,
  onDataReset,
  databaseStatus,
  firestoreStatus,
  onOpenDatabaseStatusModal,
  onOpenFirestoreStatusModal,
  appData,
  collapseSignal,
}) => {
  const [settingsSection, setSettingsSection] = useState<string | null>(initialSection);
  const [peopleTab, setPeopleTab] = useState<'accounts' | 'roles' | 'directory'>('accounts');
  useLayoutEffect(() => {
    onSectionOpenChange?.(settingsSection !== null);
    window.scrollTo({ top: 0, behavior: 'instant' });
    return () => onSectionOpenChange?.(false);
  }, [settingsSection, onSectionOpenChange]);
  const announcementBack = useRef<(() => void) | null>(null);
  const registerAnnouncementBack = useCallback((handler: (() => void) | null) => { announcementBack.current = handler; }, []);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const sectionLabels: Record<string, string> = { account: 'My Account', notifications: 'Notifications', appearance: 'Appearance', members: 'People & access', data: 'Data & backup', connection: 'Connection details', announcements: 'Announcements', notificationSchedules: 'Notification schedules', deleted: 'Delete history' };
  // Existing section content remains mounted while navigating settings.
  const isAccountCollapsed = false;
  const isAppearanceCollapsed = false;
  const isUserDatabaseCollapsed = false;
  const isChurchDirectoryCollapsed = false;
  const isDataBackupCollapsed = false;
  const isSyncLogsCollapsed = false;

  // Profile avatar feedback
  const [avatarNoticeMsg, setAvatarNoticeMsg] = useState<string | null>(null);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const avatarBusyRef = useRef(false);
  const avatarOwnerRef = useRef(currentUser.id);
  useEffect(() => { avatarOwnerRef.current = currentUser.id; return () => { avatarOwnerRef.current = ''; }; }, [currentUser.id]);

  // User management filtering
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<string>('all'); // 'all', 'admin' or a ministry role id
  const [managingUserId, setManagingUserId] = useState<string | null>(null);
  const [showCreateMember, setShowCreateMember] = useState(false);
  const [newMember, setNewMember] = useState({ displayName: '', directoryMemberId: '', username: '' });
  const [memberCreateError, setMemberCreateError] = useState('');
  const [memberNotice, setMemberNotice] = useState('');
  const memberSaveLock = useRef(false);
  const [creatingMember, setCreatingMember] = useState(false);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [memberEdit, setMemberEdit] = useState({ displayName: '', directoryMemberId: '', username: '', fullName: '', roleIds: [] as string[] });
  const [memberEditError, setMemberEditError] = useState('');
  const [credentialNotice, setCredentialNotice] = useState<{ userId: string; username: string; code: string; expiresAt: string } | null>(null);

  // Church directory names state
  const [savedNames, setSavedNames] = useState<string[]>(propSavedNames);
  React.useEffect(() => {
    setSavedNames(propSavedNames);
  }, [propSavedNames]);

  const [directoryMembers, setDirectoryMembers] = useState<DirectoryMember[]>([]);
  const [directoryLoadError, setDirectoryLoadError] = useState('');
  const refreshDirectory = async () => {
    try { const members = await fetchDirectoryMembers(); setDirectoryMembers(members); onDirectoryChanged?.(members); setDirectoryLoadError(''); }
    catch (error) { setDirectoryLoadError((error as Error).message); throw error; }
  };
  useEffect(() => { if (currentUser.role === 'admin') void refreshDirectory().catch(() => {}); }, [currentUser.id, currentUser.role]);
  // Ministry roles (labels only) and who has which.
  const [ministryRoles, setMinistryRoles] = useState<MinistryRole[]>([]);
  const [roleMap, setRoleMap] = useState<Record<string, string[]>>({});
  const [rolesError, setRolesError] = useState('');
  const refreshRoles = async () => {
    try { const [list, map] = await Promise.all([fetchMinistryRoles(), fetchProfileRoleMap()]); setMinistryRoles(list); setRoleMap(map); setRolesError(''); }
    catch (error) { setRolesError((error as Error).message); }
  };
  useEffect(() => { void refreshRoles(); }, [currentUser.id, currentUser.role]);
  const myRoleIds = roleMap[currentUser.id];
  const roleCounts = useMemo(() => { const counts: Record<string, number> = {}; Object.values(roleMap).forEach(ids => ids.forEach(id => { counts[id] = (counts[id] || 0) + 1; })); return counts; }, [roleMap]);
  const [newNameInput, setNewNameInput] = useState('');
  const [directorySaving, setDirectorySaving] = useState(false);
  const [directoryNotice, setDirectoryNotice] = useState<{ error: boolean; message: string } | null>(null);
  const [importStatus, setImportStatus] = useState<{ success: boolean; message: string } | null>(null);
  const [lyricsImportStatus, setLyricsImportStatus] = useState<{ success: boolean; message: string } | null>(null);
  const lyricsImportLock = useRef(false);
  const [lyricsImporting, setLyricsImporting] = useState(false);
  const [cleanStorageStatus, setCleanStorageStatus] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const exportLock = useRef(false);
  const importLock = useRef(false);
  const [backupDownload, setBackupDownload] = useState<{ url: string; name: string } | null>(null);
  useEffect(() => () => {
    if (backupDownload) URL.revokeObjectURL(backupDownload.url);
  }, [backupDownload]);

  // Export & prompt modals
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [showPromptModal, setShowPromptModal] = useState(false);
  const handleCopyPromptTextRequest=useRef(0);
  const promptCopyTimer=useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(()=>()=>{if(promptCopyTimer.current)clearTimeout(promptCopyTimer.current)},[]);
  const lastProcessedSignalRef = useRef<number>(0);

  useEffect(() => {
    if (!collapseSignal || collapseSignal === lastProcessedSignalRef.current) return;
    lastProcessedSignalRef.current = collapseSignal;
    if (showPromptModal) { setShowPromptModal(false); return; }
    if (showCreateMember) { setShowCreateMember(false); return; }
    if (editingMemberId) { setEditingMemberId(null); return; }
    if (selectedMemberId) { setSelectedMemberId(null); return; }
    if (settingsSection) { setSettingsSection(null); return; }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [collapseSignal, showPromptModal, showCreateMember, editingMemberId, selectedMemberId, settingsSection]);

  const closeSection = () => { if (onLeaveStartSection && initialSection && settingsSection === initialSection) onLeaveStartSection(); else setSettingsSection(null); };
  useBackLayer(showPromptModal || !!selectedMemberId || !!settingsSection || showCreateMember || !!editingMemberId, () => {
    if (creatingMember || memberSaveLock.current) return;
    if (announcementBack.current) { announcementBack.current(); return; }
    if (showCreateMember) setShowCreateMember(false);
    else if (editingMemberId) setEditingMemberId(null);
    else if (showPromptModal) setShowPromptModal(false);
    else if (selectedMemberId) setSelectedMemberId(null);
    else closeSection();
  });

  const isAdmin = currentUser.role === 'admin';
  useBackLayer(settingsSection === 'members' && peopleTab === 'accounts' && !!userSearchQuery && !selectedMemberId && !showCreateMember && !editingMemberId, () => { (document.activeElement as HTMLElement | null)?.blur(); setUserSearchQuery(''); });
  useEffect(() => {
    setCredentialNotice(null);
    setMemberEdit({ displayName: '', directoryMemberId: '', username: '', fullName: '', roleIds: [] });
    setNewMember({ displayName: '', directoryMemberId: '', username: '' });
  }, [currentUser.id, isAdmin]);
  useEffect(() => { if (settingsSection !== "members" || peopleTab !== "accounts") setCredentialNotice(null); }, [settingsSection, peopleTab]);
  useEffect(() => {
    if (!credentialNotice) return;
    const timer = window.setTimeout(() => setCredentialNotice(null), Math.max(0, Date.parse(credentialNotice.expiresAt) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [credentialNotice]);
  const statusObj = databaseStatus || firestoreStatus;
  const handleOpenStatusModal = onOpenDatabaseStatusModal || onOpenFirestoreStatusModal;

  // Handle avatar upload for current user
  const handleAvatarChange = async (file: File | null) => {
    if (avatarBusyRef.current) return;
    avatarBusyRef.current = true; setSavingAvatar(true); setAvatarNoticeMsg(null);
    try {
      if (file && file.size > 10 * 1024 * 1024) throw new Error('Choose an image smaller than 10 MB.');
      const avatarBase64 = file ? await compressImageToAvatar(file) : null;
      if (avatarOwnerRef.current !== currentUser.id) return;
      const updated = await updateMyAvatar(avatarBase64);
      if (avatarOwnerRef.current !== currentUser.id) return;
      onUpdateCurrentUser(updated);
      onUpdateUsers(users.map(user => user.id === updated.id ? updated : user));
      setAvatarNoticeMsg(file ? 'Profile picture updated.' : 'Profile picture removed.');
      setTimeout(() => setAvatarNoticeMsg(null), 4000);
    } catch (err: any) {
      setAvatarNoticeMsg(err instanceof Error ? err.message : 'Could not update profile picture. Please try again.');
      setTimeout(() => setAvatarNoticeMsg(null), 5000);
    } finally { avatarBusyRef.current = false; setSavingAvatar(false); }
  };

  // Admin changes another member's profile picture (Marius, Dec 14).
  const [memberAvatarBusy, setMemberAvatarBusy] = useState<string | null>(null);
  const [memberAvatarNotice, setMemberAvatarNotice] = useState<{ id: string; text: string; error?: boolean } | null>(null);
  const memberAvatarInputRef = useRef<HTMLInputElement>(null);
  const handleMemberAvatarChange = async (member: UserAccount, file: File | null) => {
    if (memberAvatarBusy) return;
    setMemberAvatarBusy(member.id); setMemberAvatarNotice(null);
    try {
      if (file && file.size > 10 * 1024 * 1024) throw new Error('Choose an image smaller than 10 MB.');
      const avatar = file ? await compressImageToAvatar(file) : null;
      await adminSetMemberAvatar(member.id, avatar);
      const updated = { ...member, avatar: avatar || undefined, avatarUrl: avatar || undefined, avatar_url: avatar || undefined } as UserAccount;
      onUpdateUsers(users.map(user => user.id === member.id ? updated : user));
      if (member.id === currentUser.id) onUpdateCurrentUser({ ...currentUser, avatar: avatar || undefined, avatarUrl: avatar || undefined } as UserAccount);
      setMemberAvatarNotice({ id: member.id, text: file ? 'Profile picture updated.' : 'Profile picture removed.' });
    } catch (err) {
      setMemberAvatarNotice({ id: member.id, text: err instanceof Error ? err.message : 'Could not update profile picture.', error: true });
    } finally { setMemberAvatarBusy(null); }
  };

  // Directory Name Management
  const persistDirectoryNames = async (next: string[], previous: string[]) => {
    setDirectorySaving(true);
    setDirectoryNotice(null);
    setSavedNames(next);
    try {
      await onUpdateSavedNames?.(next);
      setDirectoryNotice({ error: false, message: 'Church directory updated.' });
    } catch (error: any) {
      setSavedNames(previous);
      setDirectoryNotice({ error: true, message: error?.message || 'Could not update the church directory.' });
      throw error;
    } finally {
      setDirectorySaving(false);
    }
  };

  const handleAddDirectoryName = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newNameInput.trim();
    if (!trimmed) return;
    if (savedNames.some((n) => n.toLowerCase() === trimmed.toLowerCase())) {
      void showAppMessage('This name already exists in the church directory.');
      return;
    }
    const updated = [...savedNames, trimmed].sort();
    try {
      await persistDirectoryNames(updated, savedNames);
      setNewNameInput('');
    } catch {}
  };

  const handleDeleteDirectoryName = async (nameToDelete: string) => {
    const updated = savedNames.filter((n) => n !== nameToDelete);
    try { await persistDirectoryNames(updated, savedNames); } catch {}
  };

  // Targeted Legacy Storage Cleanup
  const handlePurgeLegacyStorage = () => {
    const clearedCount = cleanupLegacyStorage();
    setCleanStorageStatus(
      `Cleaned up obsolete browser cache keys (${clearedCount} removed). Supabase session and personal display preferences preserved.`
    );
    setTimeout(() => setCleanStorageStatus(null), 5000);
  };

  // Toggle user role
  const handleToggleUserRole = async (targetUser: UserAccount) => {
    if (targetUser.id === currentUser.id) {
      if (!(await confirmAction('Are you sure you want to change your own role? You may lose admin privileges.'))) {
        return;
      }
    }
    const nextRole = targetUser.role === 'admin' ? 'user' : 'admin';
    setManagingUserId(targetUser.id);
    try {
      await setProfileRole(targetUser.id, nextRole);
      onUpdateUsers(
        users.map((u) => (u.id === targetUser.id ? { ...u, role: nextRole } : u))
      );
      if (targetUser.id === currentUser.id) {
        onUpdateCurrentUser({ ...currentUser, role: nextRole });
      }
    } catch (err: any) {
      void showAppMessage('Failed to update role: ' + (err.message || 'Error'));
    } finally {
      setManagingUserId(null);
    }
  };

  // Toggle user active/deactivated
  const handleToggleUserActive = async (targetUser: UserAccount) => {
    if (targetUser.id === currentUser.id) {
      void showAppMessage('You cannot deactivate your own account.');
      return;
    }
    const nextActive = !targetUser.active;
    const actionLabel = nextActive ? 'activate' : 'deactivate';
    if (!(await confirmAction(`Are you sure you want to ${actionLabel} ${targetUser.username}?`))) {
      return;
    }

    setManagingUserId(targetUser.id);
    try {
      await toggleProfileActive(targetUser.id, nextActive);
      onUpdateUsers(
        users.map((u) => (u.id === targetUser.id ? { ...u, active: nextActive } : u))
      );
    } catch (err: any) {
      void showAppMessage(`Failed to ${actionLabel} user: ` + (err.message || 'Error'));
    } finally {
      setManagingUserId(null);
    }
  };

  const handleTogglePermission = async (
    targetUser: UserAccount,
    key: 'canAdd' | 'canEdit' | 'canDelete'
  ) => {
    if (targetUser.role === 'admin') return;
    const currentPermissions = targetUser.permissions || {
      canAdd: false,
      canEdit: false,
      canDelete: false,
      canUpload: true,
    };
    const nextPermissions = { ...currentPermissions, [key]: !currentPermissions[key], canUpload: true };

    setManagingUserId(targetUser.id);
    try {
      const updatedUser = await updateUserProfile(targetUser.id, nextPermissions);
      onUpdateUsers(users.map((u) => (u.id === targetUser.id ? updatedUser : u)));
    } catch (err: any) {
      void showAppMessage('Failed to update permissions: ' + (err.message || 'Error'));
    } finally {
      setManagingUserId(null);
    }
  };

  const handleToggleAccess = async (targetUser: UserAccount, key: AccessKey) => {
    if (targetUser.role === 'admin') return;
    if (!Array.isArray(targetUser.access)) { void showAppMessage('Access settings need the latest database update first.'); return; }
    const next = targetUser.access.includes(key) ? targetUser.access.filter(item => item !== key) : [...targetUser.access, key];
    setManagingUserId(targetUser.id);
    try {
      const updatedUser = await updateUserProfile(targetUser.id, { access: next });
      onUpdateUsers(users.map((u) => (u.id === targetUser.id ? updatedUser : u)));
    } catch (err: any) {
      void showAppMessage('Failed to update access: ' + (err.message || 'Error'));
    } finally {
      setManagingUserId(null);
    }
  };

  const handleCreateMember = async (event: React.FormEvent) => {
    event.preventDefault();
    if (memberSaveLock.current) return;
    memberSaveLock.current = true;
    setMemberNotice('');
    setCreatingMember(true);
    setMemberCreateError('');
    try {
      const username = newMember.username.trim().toLowerCase();
      const createdUser = await createManagedUser({ ...newMember, username });
      setCredentialNotice(createdUser.access ? { userId: createdUser.id, username, ...createdUser.access } : null);
      setMemberNotice(createdUser.access ? 'Account created. Share the setup code privately.' : 'Account created. Open it to generate a setup code.');
      await refreshDirectory().catch(() => {});
      // A refresh failure must not invite a second account creation.
      try { onUpdateUsers(await fetchAllProfiles()); }
      catch (error) {
        console.warn('Account created, but member refresh failed:', error);
        setMemberNotice('Account created. Reopen Members to refresh the list.');
      }
      setNewMember({ displayName: '', directoryMemberId: '', username: '' });
      setShowCreateMember(false);
    } catch (error: any) {
      setMemberCreateError(error?.message || 'Could not create account.');
    } finally {
      memberSaveLock.current = false;
      setCreatingMember(false);
    }
  };

  const startEditingMember = (user: UserAccount) => {
    setMemberEditError('');
    setMemberEdit({ displayName: user.displayName || user.name || user.username, directoryMemberId: user.directoryMemberId || '', username: user.username, fullName: user.fullName || '', roleIds: roleMap[user.id] || [] });
    setEditingMemberId(user.id);
  };

  const handleUpdateMember = async (event: React.FormEvent, user: UserAccount) => {
    event.preventDefault();
    if (memberSaveLock.current) return;
    memberSaveLock.current = true;
    setMemberNotice('');
    setManagingUserId(user.id);
    setMemberEditError('');
    try {
      const nextUsername = memberEdit.username.trim().toLowerCase();
      await updateManagedUser({ userId: user.id, displayName: memberEdit.displayName.trim(), directoryMemberId: memberEdit.directoryMemberId, username: nextUsername });
      if ((memberEdit.fullName.trim() || null) !== (user.fullName || null)) await updateUserProfile(user.id, { fullName: memberEdit.fullName });
      const oldRoles = roleMap[user.id] || [];
      if (oldRoles.length !== memberEdit.roleIds.length || oldRoles.some(id => !memberEdit.roleIds.includes(id))) { await setProfileRoles(user.id, memberEdit.roleIds); await refreshRoles(); }
      setCredentialNotice(notice => notice?.userId === user.id ? { ...notice, username: nextUsername } : notice);
      setMemberNotice('Account saved.');
      await refreshDirectory().catch(() => {});
      onUpdateUsers(users.map(item => item.id === user.id
        ? { ...item, directoryMemberId: memberEdit.directoryMemberId, username: nextUsername, displayName: memberEdit.displayName.trim() || nextUsername } : item));
      try { onUpdateUsers(await fetchAllProfiles()); }
      catch (error) {
        console.warn('Account saved, but member refresh failed:', error);
        setMemberNotice('Account saved. Reopen Members to refresh the list.');
      }
      setEditingMemberId(null);
      setMemberEdit({ displayName: '', directoryMemberId: '', username: '', fullName: '', roleIds: [] });
    } catch (error: any) {
      setMemberEditError(error.message || 'Could not update account.');
    } finally { memberSaveLock.current = false; setManagingUserId(null); }
  };

  const handleIssueMemberCode = async (user: UserAccount) => {
    if (memberSaveLock.current) return;
    memberSaveLock.current = true;
    setManagingUserId(user.id);
    setMemberNotice('');
    setCredentialNotice(null);
    try {
      const access = await issueManagedAccountCode(user.id);
      setCredentialNotice({ userId: user.id, username: user.username, ...access });
      setMemberNotice('Share this one-time code privately.');
    } catch (error) {
      setMemberNotice(error instanceof Error ? error.message : 'Could not issue a reset code.');
    } finally {
      memberSaveLock.current = false;
      setManagingUserId(null);
    }
  };

  const handleCopyMemberAccess = async (access: NonNullable<typeof credentialNotice>) => {
    try {
      const copied = await copyWithFeedback(formatAccountAccess(access.username, access.code, access.expiresAt), 'Setup or reset code copied.');
      setMemberNotice(copied ? 'One-time code copied.' : 'Copying was blocked. You can select and copy the code.');
    } catch (error) {
      setMemberNotice(error instanceof Error ? error.message : 'Could not copy the code.');
    }
  };

  const handleDeleteMember = async (user: UserAccount) => {
    if (user.id === currentUser.id || !(await confirmAction(`Permanently delete ${user.displayName || user.username}?`))) return;
    setManagingUserId(user.id);
    try {
      await deleteManagedUser(user.id);
      await refreshDirectory().catch(() => {});
      onUpdateUsers(users.filter(item => item.id !== user.id));
      setSelectedMemberId(null);
    } catch (error: any) {
      void showAppMessage(error.message || 'Could not delete account.');
    } finally { setManagingUserId(null); }
  };

  // Export JSON Backup
  const handleExportBackup = async () => {
    if (exportLock.current || importLock.current) return;
    exportLock.current = true;
    setIsExporting(true);
    setBackupDownload(null);
    try {
      const backup = await exportChurchArchive(message => setImportStatus({ success: true, message }));
      const json = exportChurchDataJSON(backup, false);
      setBackupDownload({
        url: URL.createObjectURL(new Blob([json], { type: 'application/json' })),
        name: `qnlbc_data_backup_${new Date().toISOString().slice(0, 10)}.json`,
      });
      setImportStatus({ success: true, message: 'Export ready. Select Download export to save the file.' });
    } catch (error) {
      setImportStatus({ success: false, message: error instanceof Error ? error.message : 'Backup failed. Please try again.' });
    } finally {
      exportLock.current = false;
      setIsExporting(false);
    }
  };

  // Import JSON Backup directly to Supabase
  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || importLock.current || exportLock.current) return;

    importLock.current = true;
    setIsImporting(true);
    setImportStatus({ success: true, message: 'Reading legacy JSON file…' });

    const reader = new FileReader();
    reader.onload = async (event) => {
      let writesStarted = false;
      try {
        const text = event.target?.result as string;
        const parsed = JSON.parse(text);
        if (parsed?.format === 'qnlbc-database-archive') {
          throw new Error('This file is a church data export. Select an older legacy JSON file for this importer.');
        }
        const collections = ['songs', 'setlists', 'birthdays', 'anniversaries', 'visitors',
          'specialRecognitions', 'specialNumbers', 'practiceEntries', 'choirEntries', 'savedNames'];
        if (!parsed || !collections.some(key => Array.isArray(parsed[key]) && parsed[key].length > 0)) {
          throw new Error('The file has no supported legacy records.');
        }

        setImportStatus({
          success: true,
          message: 'Importing legacy records…',
        });
        writesStarted = true;

        const normalize = (value: unknown) => String(value || '').trim().toLowerCase();
        const songIdMap = new Map<string, string>();
        const restoredSongs = [...(appData?.songs || [])];
        const claimedExistingSongIds = new Set<string>();

        // Restore songs first so legacy setlist references can be remapped to Supabase UUIDs.
        if (Array.isArray(parsed.songs)) {
          for (let index = 0; index < parsed.songs.length; index++) {
            const sourceSong = parsed.songs[index];
            const existingSong = (appData?.songs || []).find(
              (song) =>
                !claimedExistingSongIds.has(song.id) &&
                normalize(song.title) === normalize(sourceSong.title) &&
                normalize(song.artist) === normalize(sourceSong.artist)
            );
            if (existingSong) claimedExistingSongIds.add(existingSong.id);
            const draft = existingSong
              ? { ...existingSong, ...sourceSong, id: existingSong.id, revision: existingSong.revision }
              : sourceSong;
            const saved = await supabaseSaveSong(draft, !existingSong);
            if (sourceSong.id) songIdMap.set(sourceSong.id, saved.id);
            const currentIndex = restoredSongs.findIndex((song) => song.id === saved.id);
            if (currentIndex >= 0) restoredSongs[currentIndex] = saved;
            else restoredSongs.push(saved);
            if (index % 25 === 0 || index === parsed.songs.length - 1) {
              setImportStatus({
                success: true,
                message: `Restoring songs ${index + 1} of ${parsed.songs.length}...`,
              });
            }
          }
        }

        // Restore setlists
        if (Array.isArray(parsed.setlists)) {
          const remapItems = (items: any[] = []) =>
            items.map((item) => {
              const matchedSong = restoredSongs.find(
                (song) => normalize(song.title) === normalize(item.title)
              );
              return {
                ...item,
                songId: songIdMap.get(item.songId || item.song_id) || matchedSong?.id,
                song_id: songIdMap.get(item.songId || item.song_id) || matchedSong?.id,
              };
            });
          for (const sourceSetlist of parsed.setlists) {
            const existingSetlist = (appData?.setlists || []).find(
              (setlist) =>
                setlist.date === sourceSetlist.date &&
                (setlist.type || 'sunday') === (sourceSetlist.type || 'sunday')
            );
            const remappedSetlist = {
              ...sourceSetlist,
              ...(existingSetlist
                ? { id: existingSetlist.id, revision: existingSetlist.revision }
                : {}),
              sundaySchool: sourceSetlist.sundaySchool
                ? { ...sourceSetlist.sundaySchool, songs: remapItems(sourceSetlist.sundaySchool.songs) }
                : undefined,
              worshipService: sourceSetlist.worshipService
                ? { ...sourceSetlist.worshipService, songs: remapItems(sourceSetlist.worshipService.songs) }
                : undefined,
              program: sourceSetlist.program
                ? { ...sourceSetlist.program, songs: remapItems(sourceSetlist.program.songs) }
                : undefined,
            };
            await supabaseSaveSetlist(remappedSetlist, !existingSetlist);
          }
        }

        // Restore celebrants
        if (Array.isArray(parsed.birthdays)) {
          for (const b of parsed.birthdays) {
            await supabaseSaveBirthday(b);
          }
        }
        if (Array.isArray(parsed.anniversaries)) {
          for (const a of parsed.anniversaries) {
            await supabaseSaveAnniversary(a);
          }
        }
        if (Array.isArray(parsed.visitors)) {
          for (const v of parsed.visitors) {
            await supabaseSaveVisitor(v);
          }
        }
        if (Array.isArray(parsed.specialRecognitions)) {
          for (const r of parsed.specialRecognitions) {
            await supabaseSaveSpecialRecognition(r);
          }
        }
        if (Array.isArray(parsed.specialNumbers)) {
          for (const sn of parsed.specialNumbers) {
            await supabaseSaveSpecialNumber(sn);
          }
        }
        if (Array.isArray(parsed.practiceEntries)) {
          for (const p of parsed.practiceEntries) {
            await supabaseSavePracticeEntry(p);
          }
        }
        if (Array.isArray(parsed.choirEntries)) {
          for (const c of parsed.choirEntries) {
            await supabaseSaveChoirEntry(c);
          }
        }
        if (Array.isArray(parsed.savedNames)) {
          await supabaseSaveMinistrySavedNames(parsed.savedNames);
          if (onUpdateSavedNames) onUpdateSavedNames(parsed.savedNames);
        }

        setImportStatus({
          success: true,
          message: 'Legacy records imported.',
        });

        onDataReset();
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Could not import the file.';
        setImportStatus({
          success: false,
          message: writesStarted ? `Legacy import stopped. Earlier records may already have been saved. ${message}` : message,
        });
      } finally {
        importLock.current = false;
        setIsImporting(false);
      }
    };
    const readFailed = () => {
      setImportStatus({ success: false, message: 'Could not read the legacy JSON file.' });
      importLock.current = false;
      setIsImporting(false);
    };
    reader.onerror = reader.onabort = readFailed;
    try { reader.readAsText(file); } catch { readFailed(); }
    e.target.value = '';
  };

  // Batch Lyrics Import
  const handleBatchLyricsImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const files = Array.from(input.files || []);
    if (!files.length || lyricsImportLock.current) return;
    lyricsImportLock.current = true; setLyricsImporting(true);
    try {
      const res = await importBatchLyricsTxt(files, message => setLyricsImportStatus({ success: true, message }));
      setLyricsImportStatus({ success: true, message: res.message });
      onDataReset();
    } catch (err: any) {
      setLyricsImportStatus({ success: false, message: 'Failed to process files: ' + err.message });
    } finally {
      input.value = ''; lyricsImportLock.current = false; setLyricsImporting(false);
    }
  };

  // AI Studio Migration prompt helpers
  const handleCopyPromptText = async () => {
    const request=++handleCopyPromptTextRequest.current;
    setCopiedPrompt(false);
    if (promptCopyTimer.current) clearTimeout(promptCopyTimer.current);
    if (!await copyWithFeedback(MIGRATION_PROMPT_TEXT, 'Prompt copied.')) return;
    if (request !== handleCopyPromptTextRequest.current) return;
    setCopiedPrompt(true);
    if (promptCopyTimer.current) clearTimeout(promptCopyTimer.current);
    promptCopyTimer.current=setTimeout(() => setCopiedPrompt(false),2500);
  };

  const handleDownloadPromptMd = () => {
    const blob = new Blob([MIGRATION_PROMPT_TEXT], { type: 'text/markdown;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'qnlbc_migration_prompt.md';
    link.click();
    URL.revokeObjectURL(url);
  };

  // Filtered users for table rendering
  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      const matchesSearch =
        u.username.toLowerCase().includes(userSearchQuery.trim().toLowerCase()) ||
        ((u.displayName || u.name || '').toLowerCase().includes(userSearchQuery.trim().toLowerCase())) ||
        ((u.fullName || '').toLowerCase().includes(userSearchQuery.trim().toLowerCase()));
      const matchesRole =
        userRoleFilter === 'all'
          ? true
          : userRoleFilter === 'admin'
          ? u.role === 'admin'
          : (roleMap[u.id] || []).includes(userRoleFilter);
      return matchesSearch && matchesRole;
    });
  }, [users, userSearchQuery, userRoleFilter, roleMap]);

  return (
    <div className="ui-revamp settings-screen space-y-5 max-w-3xl mx-auto pb-8">
      {settingsSection && <header className="space-y-3">
        {settingsSection && <button type="button" className="ui-back" onClick={() => { if (selectedMemberId) { setSelectedMemberId(null); setEditingMemberId(null); } else closeSection(); }}>{selectedMemberId ? '← All accounts' : onLeaveStartSection && initialSection && settingsSection === initialSection ? '← Profile' : '← Settings'}</button>}
        <h2 className="text-2xl font-semibold">{selectedMemberId ? 'Member account' : settingsSection ? sectionLabels[settingsSection] : 'Settings'}</h2>
      </header>}
      {!settingsSection && <nav aria-label="Settings sections" className="space-y-5">
        {/* Settings home (Marius, Dec 12): your card on top, then App, Admin (admins only) and Help groups. Sign out stays last. */}
        <button type="button" className="settings-me-card" onClick={() => setSettingsSection('account')} aria-label="My account">
          <span className="settings-me-avatar">{currentUser.avatar ? <img src={currentUser.avatar} alt="" referrerPolicy="no-referrer" /> : (currentUser.displayName || currentUser.username).slice(0, 1).toUpperCase()}</span>
          <span className="min-w-0 flex-1 text-left">
            <span className="block truncate font-semibold">{currentUser.displayName || currentUser.name || currentUser.username}</span>
            <span className="block truncate text-sm text-slate-500 dark:text-slate-400">{currentUser.fullName ? `${currentUser.fullName} · ` : ''}@{currentUser.username} · {isAdmin ? 'Admin' : 'Member'}</span>
          </span>
          <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-slate-400" />
        </button>
        {([
          ['App', [['notifications', Bell, 'Sounds, daily verse'], ['appearance', Palette, 'Dark mode, font']]],
          ...(isAdmin ? [['Admin', [['members', Users, 'Accounts, roles, access, directory'], ['announcements', Megaphone, 'Messages to the team'], ['notificationSchedules', AlarmClock, 'When reminders go out'], ['deleted', History, 'What was deleted and who deleted it'], ['data', Database, 'Backup, import, connection']]]] : []),
        ] as [string, [string, typeof Bell, string][]][]).map(([title, rows]) => <section key={title} aria-label={title}>
          <h3 className="settings-group-title">{title}</h3>
          <div className="settings-group">
            {rows.map(([section, Icon, detail]) => <button key={section} type="button" className="settings-group-row" onClick={() => { if (section === 'members') setPeopleTab('accounts'); setSettingsSection(section); }}>
              <Icon aria-hidden="true" className="h-5 w-5 shrink-0 text-[var(--ui-primary)] dark:text-[var(--ui-accent)]" />
              <span className="min-w-0 flex-1 text-left"><span className="block font-medium">{sectionLabels[section]}</span><span className="block text-xs text-slate-500 dark:text-slate-400">{detail}</span></span>
              <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
            </button>)}
          </div>
        </section>)}
        <section aria-label="Help">
          <h3 className="settings-group-title">Help</h3>
          <div className="settings-group">
            <a href="./privacy.html" className="settings-group-row"><ShieldCheck aria-hidden="true" className="h-5 w-5 shrink-0 text-[var(--ui-primary)] dark:text-[var(--ui-accent)]" /><span className="min-w-0 flex-1 font-medium">Privacy &amp; account requests</span><ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" /></a>
            <div className="settings-group-row"><span className="min-w-0 flex-1 text-sm text-slate-500 dark:text-slate-400">Something not working? Copy this and send it to the admin.</span><CopyDiagnostics /></div>
          </div>
        </section>
      </nav>}
      {isAdmin && settingsSection === 'members' && !selectedMemberId && <div role="tablist" aria-label="People & Accounts sections" className="grid grid-cols-3 gap-1 rounded-2xl border border-slate-200 bg-slate-100 p-1.5 dark:border-slate-700 dark:bg-slate-800" onKeyDown={event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const order = ['accounts', 'roles', 'directory'] as const, index = order.indexOf(peopleTab);
        const next = event.key === 'Home' ? 'accounts' : event.key === 'End' ? 'directory' : order[(index + (event.key === 'ArrowLeft' ? 2 : 1)) % 3];
        setPeopleTab(next); document.getElementById(`people-${next}-tab`)?.focus();
      }}>
        {(['accounts', 'roles', 'directory'] as const).map(tab => <button key={tab} type="button" role="tab" id={`people-${tab}-tab`} aria-controls={`people-${tab}-panel`} aria-selected={peopleTab === tab} tabIndex={peopleTab === tab ? 0 : -1} onClick={() => setPeopleTab(tab)} className={`min-h-11 rounded-xl px-3 text-sm font-semibold transition-colors ${peopleTab === tab ? 'bg-blue-700 text-white' : 'text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700'}`}>{tab === 'accounts' ? 'Accounts' : tab === 'roles' ? 'Roles' : 'Directory'}</button>)}
      </div>}

      {/* Container 1: Current Account */}
      <div hidden={settingsSection !== 'account' || !!selectedMemberId} className="ui-settings-panel bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden transition-all">
        <div

          className="p-4 sm:p-5 flex items-center justify-between gap-3 cursor-pointer select-none group hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
        >
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 border border-sky-200 dark:border-sky-900 shrink-0">
              <UserCheck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>Account</span>
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-2">

            <div className="p-1 rounded-lg text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200 transition-all">
              <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isAccountCollapsed ? '' : 'rotate-180'}`} />
            </div>
          </div>
        </div>

        {!isAccountCollapsed && (
          <div className="p-4 sm:p-5 pt-0 space-y-4 border-t border-slate-100 dark:border-slate-800">
            {avatarNoticeMsg && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 flex items-start gap-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{avatarNoticeMsg}</span>
              </div>
            )}

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row items-start sm:items-center gap-4">
              <div className="relative shrink-0">
                <div className="w-16 h-16 sm:w-18 sm:h-18 rounded-full ring-3 ring-white dark:ring-slate-800 bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 flex items-center justify-center font-bold text-xl overflow-hidden shadow-xs">
                  {currentUser.avatar ? (
                    <img
                      src={currentUser.avatar}
                      alt={currentUser.username}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span>{currentUser.username.substring(0, 2).toUpperCase()}</span>
                  )}
                </div>
                <label
                  className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 ring-2 ring-white dark:ring-slate-800 flex items-center justify-center shadow-xs cursor-pointer hover:scale-105 transition-transform"
                  title="Change profile picture"
                >
                  <Camera className="w-3 h-3" />
                  <input
                    ref={avatarInputRef}
                    aria-label="Profile picture"
                    disabled={savingAvatar}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleAvatarChange(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              <div className="flex-1 space-y-1">
                <div className="flex items-center gap-2">
                  <h4 className="text-base font-bold text-slate-900 dark:text-white">
                    {currentUser.name || currentUser.username}
                  </h4>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                      currentUser.role === 'admin'
                        ? 'bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800'
                        : 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                    }`}
                  >
                    {currentUser.role === 'admin' ? 'Administrator' : 'Team Member'}
                  </span>
                </div>
                {currentUser.fullName && <p className="text-sm text-slate-700 dark:text-slate-200">{currentUser.fullName}</p>}
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                  {currentUser.username}
                </p>
                <RoleTags roles={ministryRoles} roleIds={myRoleIds} />
                <div className="flex flex-wrap gap-2 pt-2">
                  <button type="button" disabled={savingAvatar} onClick={() => avatarInputRef.current?.click()} className="min-h-11 rounded-xl border border-slate-300 dark:border-slate-600 px-3 text-sm font-semibold disabled:opacity-50">{savingAvatar ? 'Saving picture…' : 'Change profile picture'}</button>
                  {currentUser.avatar && <button type="button" disabled={savingAvatar} onClick={() => void handleAvatarChange(null)} className="min-h-11 px-3 text-sm text-slate-500 disabled:opacity-50">Remove picture</button>}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Container 2: Appearance & Theme */}
      <div hidden={settingsSection !== 'appearance'} className="ui-settings-panel bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden transition-all">
        <div

          className="p-4 sm:p-5 flex items-center justify-between gap-3 cursor-pointer select-none group hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
        >
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-900 shrink-0">
              {theme === 'dark' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Appearance
              </h3>
            </div>
          </div>

          <div className="p-1 rounded-lg text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200 transition-all">
            <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isAppearanceCollapsed ? '' : 'rotate-180'}`} />
          </div>
        </div>

        {!isAppearanceCollapsed && (
          <div className="p-4 sm:p-5 pt-0 space-y-4 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <div>
                <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white block">
                  Display mode
                </span>

              </div>
              <button
                type="button"
                onClick={onToggleTheme}
                className="px-3.5 py-2 rounded-xl text-xs font-bold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 transition-colors flex items-center gap-2 cursor-pointer shadow-2xs"
              >
                {theme === 'dark' ? (
                  <>
                    <Sun className="w-4 h-4 text-amber-500" />
                    <span>Light Mode</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-4 h-4 text-slate-700" />
                    <span>Dark Mode</span>
                  </>
                )}
              </button>
            </div>

            {/* Targeted Cache & Legacy Storage Tool */}
            <div className="space-y-2">
              <label htmlFor="app-font" className="block text-sm font-semibold">App font</label>
              <SheetSelect id="app-font" value={appFont} onChange={event => onChangeAppFont(event.target.value as AppFont)} className="w-full min-h-11 rounded-xl border border-slate-300 bg-white p-3 text-base text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                {APP_FONTS.map(font => <option key={font} value={font}>{font}</option>)}
              </SheetSelect>

            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white block">
                  Legacy cache
                </span>

              </div>
              <button
                type="button"
                onClick={handlePurgeLegacyStorage}
                className="px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-200 text-xs font-semibold shrink-0 cursor-pointer transition-colors"
              >
                Clear legacy cache
              </button>
            </div>
            {cleanStorageStatus && (
              <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-300 text-xs flex items-center gap-2">
                <CheckCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{cleanStorageStatus}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Container 3: Church Members & permissions (Admin Only) */}
      {isAdmin && (
        <div id="people-accounts-panel" role="tabpanel" aria-labelledby="people-accounts-tab" hidden={settingsSection !== 'members' || peopleTab !== 'accounts'} className="ui-settings-panel bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden transition-all">
          <div

            className="p-4 sm:p-5 flex items-center justify-between gap-3 cursor-pointer select-none group hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
          >
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-900 shrink-0">
                <Shield className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                    Members & permissions
                  </h3>
                  <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                    {users.length} {users.length === 1 ? 'Member' : 'Members'}
                  </span>
                </div>

              </div>
            </div>

            <div className="p-1 rounded-lg text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200 transition-all">
              <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isUserDatabaseCollapsed ? '' : 'rotate-180'}`} />
            </div>
          </div>

          {!isUserDatabaseCollapsed && (
            <div className="p-4 sm:p-5 pt-0 space-y-4 border-t border-slate-100 dark:border-slate-800">
              {!selectedMemberId && <label className="block text-sm font-medium">Find account<input type="text" autoComplete="off" className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-900" placeholder="Name or username" value={userSearchQuery} onChange={event => setUserSearchQuery(event.target.value)} /></label>}
              <div className={selectedMemberId ? 'hidden' : 'flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2'}>
                {/* Filter: everyone, admins, or one ministry role */}
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  {[['all', `All (${users.length})`], ['admin', `Admins (${users.filter((u) => u.role === 'admin').length})`], ...ministryRoles.map(role => [role.id, `${role.name} (${roleCounts[role.id] || 0})`])].map(([id, label]) => (
                    <button key={id} type="button" aria-pressed={userRoleFilter === id} onClick={() => setUserRoleFilter(id)}
                      className={`min-h-9 rounded-full border px-3 text-xs font-semibold transition-colors ${userRoleFilter === id ? 'border-blue-700 bg-blue-700 text-white' : 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'}`}>{label}</button>
                  ))}
                </div>
                <button type="button" className="ui-primary" onClick={() => setShowCreateMember(value => !value)}>
                  <Plus className="h-4 w-4" /> New member
                </button>
              </div>

              {memberNotice && <p role="status" className="text-sm text-slate-600 dark:text-slate-300">{memberNotice}</p>}
              {!selectedMemberId && showCreateMember && <div role="dialog" aria-modal="true" aria-labelledby="create-member-title" className="ui-form-screen fixed inset-0 z-50 flex flex-col">
                <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                  <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 p-4"><h3 id="create-member-title" className="font-bold">Create account</h3><button type="button" disabled={creatingMember} aria-label="Close create account" onClick={() => setShowCreateMember(false)} className="p-2"><X className="h-5 w-5" /></button></div>
                  <form onSubmit={handleCreateMember} className="ui-modal-form">
                    <div className="ui-form-body">
                <DirectoryAccountSelect members={directoryMembers} value={newMember.directoryMemberId} onChange={(directoryMemberId, displayName) => setNewMember({ ...newMember, directoryMemberId, displayName: directoryMemberId ? displayName : newMember.displayName })} />
                <label className="block text-sm font-medium">Name<input required maxLength={160} readOnly={!!newMember.directoryMemberId} autoComplete="name" className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base read-only:opacity-70 dark:border-slate-700 dark:bg-slate-900" value={newMember.displayName} onChange={event => setNewMember({ ...newMember, displayName: event.target.value })} /></label>
                <label className="block text-sm font-medium">Username<input required autoCapitalize="none" autoComplete="off" className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base dark:border-slate-700 dark:bg-slate-900" value={newMember.username} onChange={event => setNewMember({ ...newMember, username: event.target.value.toLowerCase() })} /></label>
                {memberCreateError && <p role="alert" className="text-sm text-rose-600">{memberCreateError}</p>}
                    </div>
                    <div className="ui-form-actions flex justify-end gap-3"><button type="button" disabled={creatingMember} onClick={() => setShowCreateMember(false)} className="ui-secondary">Cancel</button><button type="submit" disabled={creatingMember} className="ui-primary">{creatingMember ? 'Creating…' : 'Create account'}</button></div>
                  </form>
                </div>
              </div>}

              {credentialNotice && (!selectedMemberId || selectedMemberId === credentialNotice.userId) && <section aria-label="One-time account code" className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-900 dark:bg-emerald-950/40">
                <div className="flex items-center justify-between gap-3"><p className="text-sm font-semibold">Setup or reset code</p><button type="button" aria-label="Dismiss account code" className="min-h-11 min-w-11" onClick={() => setCredentialNotice(null)}><X className="h-4 w-4" /></button></div>
                <p className="text-sm">{credentialNotice.username} · Expires {new Date(credentialNotice.expiresAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</p>
                <p className="select-all break-all font-mono text-sm">{credentialNotice.code}</p>
                <button type="button" className="ui-secondary w-full" onClick={() => void handleCopyMemberAccess(credentialNotice)}><Copy className="h-4 w-4" /> Copy one-time code</button>
              </section>}


              <div className={selectedMemberId ? 'space-y-3' : 'member-account-list divide-y divide-slate-200 dark:divide-slate-800'}>
                {(selectedMemberId ? users.filter(u => u.id === selectedMemberId) : filteredUsers).map((u) => {
                  const isCurrent = u.id === currentUser.id;
                  const isManaging = managingUserId === u.id;
                  if (!selectedMemberId) {
                    const name = u.displayName || u.name || u.username;
                    const avatar = u.avatar || u.avatarUrl || u.avatar_url;
                    return <article key={u.id} aria-label={`Account: ${name}`} className="member-account-row">
                      <div className="h-10 w-10 overflow-hidden rounded-full border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800 flex items-center justify-center text-sm font-semibold">
                        {avatar ? <img src={avatar} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" /> : name.slice(0,2).toUpperCase()}
                      </div>
                      <button type="button" className="member-account-identity min-w-0 text-left" aria-label={`Manage account for ${name}`} title={name} onClick={() => setSelectedMemberId(u.id)}>
                        <span className="member-account-name"><span className="min-w-0 break-words font-semibold">{name}{isCurrent && <span className="hidden sm:inline"> (You)</span>}</span><span className="member-account-role rounded bg-slate-100 px-1.5 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">{u.role === 'admin' ? 'Admin' : 'Member'}</span></span>
                        <span className="member-account-username block break-all text-slate-500 dark:text-slate-400">{u.fullName ? `${u.fullName} · ` : ''}{u.username}</span>
                        <RoleTags roles={ministryRoles} roleIds={roleMap[u.id]} />
                        {u.active === false && <span className="mt-1 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500 dark:bg-slate-800">Deactivated</span>}
                      </button>
                      <div className="min-w-0"><CardActions label={name} disabled={isManaging} onEdit={() => { setSelectedMemberId(u.id); startEditingMember(u); }} onDelete={isCurrent ? undefined : () => void handleDeleteMember(u)} /></div>
                    </article>;
                  }
                  const detailAvatar = u.avatar || u.avatarUrl || u.avatar_url;
                  const detailName = u.displayName || u.name || u.username;
                  return <article key={u.id} className="space-y-3">
                    {selectedMemberId && <div className="flex items-center gap-3">
                      <div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-full border border-slate-200 bg-slate-100 text-lg font-semibold dark:border-slate-700 dark:bg-slate-800">
                        {detailAvatar ? <img src={detailAvatar} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" /> : detailName.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <input ref={memberAvatarInputRef} type="file" accept="image/*" className="hidden" aria-label={`Choose profile picture for ${detailName}`} onChange={event => { const file = event.target.files?.[0] || null; event.target.value = ''; if (file) void handleMemberAvatarChange(u, file); }} />
                        <button type="button" disabled={!!memberAvatarBusy} className="ui-secondary" onClick={() => memberAvatarInputRef.current?.click()}><Camera className="h-4 w-4" />{memberAvatarBusy === u.id ? 'Saving picture…' : 'Change picture'}</button>
                        {detailAvatar && <button type="button" disabled={!!memberAvatarBusy} className="min-h-11 px-2 text-sm text-slate-500 disabled:opacity-50" onClick={() => void handleMemberAvatarChange(u, null)}>Remove</button>}
                      </div>
                    </div>}
                    {selectedMemberId && memberAvatarNotice?.id === u.id && <p role={memberAvatarNotice.error ? 'alert' : 'status'} className={`text-sm ${memberAvatarNotice.error ? 'text-rose-600' : 'text-emerald-600'}`}>{memberAvatarNotice.text}</p>}
                    <div className="space-y-1 min-w-0">
                      <h3 className="font-semibold break-words">{u.displayName || u.name || u.username}{isCurrent ? ' (You)' : ''}</h3>
                      {u.fullName && <p className="text-sm">{u.fullName}</p>}
                      <p className="text-sm text-slate-600 dark:text-slate-300">{u.role === 'admin' ? 'Admin' : 'Member'} · {u.active !== false ? 'Active' : 'Deactivated'}</p>
                      <RoleTags roles={ministryRoles} roleIds={roleMap[u.id]} />
                    </div>
                    <p className="text-sm">Username <span className="font-mono">{u.username}</span></p>
                    {!selectedMemberId ? <div className="flex flex-wrap gap-2"><button type="button" disabled={isManaging} className="ui-secondary" onClick={() => { setSelectedMemberId(u.id); startEditingMember(u); }}><Pencil className="h-4 w-4" /> Edit account</button><button type="button" className="ui-secondary" onClick={() => setSelectedMemberId(u.id)}>Manage permissions</button></div> : <>
                      {editingMemberId === u.id && <div role="dialog" aria-modal="true" aria-labelledby="edit-member-title" className="ui-form-screen fixed inset-0 z-50 flex flex-col">
                        <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 p-4"><h3 id="edit-member-title" className="font-bold">Edit account</h3><button type="button" disabled={isManaging} aria-label="Close edit account" onClick={() => setEditingMemberId(null)} className="p-2"><X className="h-5 w-5" /></button></div>
                          <form onSubmit={event => handleUpdateMember(event, u)} className="ui-modal-form">
                            <div className="ui-form-body">
                        <DirectoryAccountSelect members={directoryMembers} value={memberEdit.directoryMemberId} accountId={u.id} onChange={(directoryMemberId, displayName) => setMemberEdit({ ...memberEdit, directoryMemberId, displayName: directoryMemberId ? displayName : memberEdit.displayName })} />
                <label className="block text-sm font-medium">Name<input required maxLength={160} readOnly={!!memberEdit.directoryMemberId} autoComplete="name" className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base read-only:opacity-70 dark:border-slate-700 dark:bg-slate-900" value={memberEdit.displayName} onChange={event => setMemberEdit({ ...memberEdit, displayName: event.target.value })} /></label>
                        <label className="block text-sm font-medium">Full name<input maxLength={160} autoComplete="off" placeholder="Buong pangalan" className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base dark:border-slate-700 dark:bg-slate-900" value={memberEdit.fullName} onChange={event => setMemberEdit({ ...memberEdit, fullName: event.target.value })} /></label>
                        <label className="block text-sm font-medium">Username<input required autoCapitalize="none" className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-900" value={memberEdit.username} onChange={event => setMemberEdit({ ...memberEdit, username: event.target.value.toLowerCase() })} /></label>
                        <RolePicker roles={ministryRoles} value={memberEdit.roleIds} disabled={isManaging} onChange={roleIds => setMemberEdit({ ...memberEdit, roleIds })} />
                        {memberEditError && <p role="alert" className="text-sm text-rose-600">{memberEditError}</p>}
                            </div>
                            <div className="ui-form-actions flex justify-end gap-3"><button type="button" className="ui-secondary" disabled={isManaging} onClick={() => setEditingMemberId(null)}>Cancel</button><button type="submit" className="ui-primary" disabled={isManaging}>Save</button></div>
                          </form>
                        </div>
                      </div>}
                      <h4 className="settings-group-title">Access</h4>
                      {u.role === 'admin' ? <p className="text-sm">Administrators have full access.</p> : <div className="divide-y divide-slate-200 dark:divide-slate-800">
                        {([['canAdd', 'Add'], ['canEdit', 'Edit'], ['canDelete', 'Delete']] as const).map(([key, label]) => {
                          const enabled = Boolean(u.permissions?.[key]);
                          return <button key={key} type="button" role="switch" aria-checked={enabled} disabled={isManaging || !u.active}
                            onClick={() => handleTogglePermission(u, key)} className="ui-settings-row">
                            <span>{label}</span><span aria-hidden="true" className={`settings-switch${enabled ? ' is-on' : ''}`} />
                          </button>;
                        })}
                        <div className="ui-settings-row"><span>Upload</span><span aria-hidden="true" className="settings-switch is-on opacity-60" /></div>
                        {ACCESS_GROUPS.map(group => <div key={group.title} className="pt-4">
                          <h4 className="settings-group-title">{group.title}</h4>
                          {group.items.map(item => {
                            const enabled = hasAccess(u, item.key);
                            return <button key={item.key} type="button" role="switch" aria-checked={enabled} disabled={isManaging || !u.active}
                              onClick={() => void handleToggleAccess(u, item.key)} className="ui-settings-row">
                              <span className="text-left">{item.label}{item.detail && <span className="block text-xs text-slate-500">{item.detail}</span>}</span><span aria-hidden="true" className={`settings-switch${enabled ? ' is-on' : ''}`} />
                            </button>;
                          })}
                        </div>)}
                      </div>}
                      {isManaging && <p role="status">Saving…</p>}
                      <h4 className="settings-group-title pt-3">Account</h4>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" disabled={isManaging} onClick={() => startEditingMember(u)} className="ui-secondary"><Pencil className="h-4 w-4" /> Edit name &amp; roles</button>
                        <button type="button" className="ui-secondary" disabled={isManaging || !u.active} onClick={() => void handleIssueMemberCode(u)}><Key className="h-4 w-4" /> Generate reset code</button>
                        <button type="button" disabled={isManaging} onClick={() => handleToggleUserRole(u)} className="ui-secondary">{u.role === 'admin' ? 'Make member' : 'Make admin'}</button>
                      </div>
                      {!isCurrent && <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                        <button type="button" disabled={isManaging} onClick={() => handleToggleUserActive(u)} className="ui-secondary text-rose-600">{u.active !== false ? 'Deactivate' : 'Activate'}</button>
                        <button type="button" disabled={isManaging} onClick={() => void handleDeleteMember(u)} className="ui-secondary text-rose-600"><Trash2 className="h-4 w-4" /> Delete account</button>
                      </div>}
                    </>}
                  </article>;
                })}
                {!selectedMemberId && filteredUsers.length === 0 && <p>No members match your search.</p>}
              </div>
            </div>
          )}
        </div>
      )}

      {settingsSection === 'notifications' && <div className="space-y-5">
        <NotificationSoundSettings key={currentUser.id} userId={currentUser.id} />
        <BibleReminders key={currentUser.id} userId={currentUser.id} isAdmin={false} books={{}} show="daily" />
      </div>}
      {isAdmin && settingsSection === 'announcements' && <AdminAnnouncements key={currentUser.id} onBackHandlerChange={registerAnnouncementBack} />}
      {isAdmin && settingsSection === 'notificationSchedules' && <NotificationScheduleSettings key={currentUser.id} />}
      {isAdmin && settingsSection === 'deleted' && <DeletionHistory key={currentUser.id} />}
      {isAdmin && settingsSection === 'members' && peopleTab === 'roles' && !selectedMemberId && <div id="people-roles-panel" role="tabpanel" aria-labelledby="people-roles-tab"><MinistryRolesManagement roles={ministryRoles} counts={roleCounts} onRefresh={refreshRoles} loadError={rolesError} /></div>}
      {isAdmin && settingsSection === 'members' && peopleTab === 'directory' && <div id="people-directory-panel" role="tabpanel" aria-labelledby="people-directory-tab"><DirectoryManagement members={directoryMembers} onRefresh={refreshDirectory} /></div>}

      {directoryLoadError && isAdmin && settingsSection === 'members' && <p role="alert" className="text-sm text-rose-600">{directoryLoadError}<button type="button" className="ml-2 underline" onClick={() => void refreshDirectory().catch(() => {})}>Retry directory</button></p>}

      {/* Container 5: Data management (Admin Only) */}
      {isAdmin && (
        <div hidden={settingsSection !== 'data'} className="ui-settings-panel bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden transition-all">
          <div

            className="p-4 sm:p-5 flex items-center justify-between gap-3 cursor-pointer select-none group hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
          >
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900 shrink-0">
                <Database className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  Data management
                </h3>

              </div>
            </div>

            <div className="p-1 rounded-lg text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200 transition-all">
              <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isDataBackupCollapsed ? '' : 'rotate-180'}`} />
            </div>
          </div>

          {!isDataBackupCollapsed && (
            <div className="p-4 sm:p-5 pt-0 space-y-5 settings-data-tools border-t border-slate-100 dark:border-slate-800">
              <SongExport />
              {/* Batch Lyrics Import */}
              <div className="settings-section-divider space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5" />
                  <span>Import songs</span>
                </h4>

                {lyricsImportStatus && (
                  <div
                    className={`p-3.5 rounded-xl border flex items-start gap-2 text-xs font-semibold ${
                      lyricsImportStatus.success
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-300'
                        : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-300'
                    }`}
                  >
                    {lyricsImportStatus.success ? (
                      <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    )}
                    <span>{lyricsImportStatus.message}</span>
                  </div>
                )}

                <label className="data-tool-action">
                  <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 shrink-0">
                    <Music className="w-5 h-5 text-indigo-600" />
                  </div>
                  <div className="flex-1">
                    <span className="text-sm font-bold text-slate-900 dark:text-white block">
                      {lyricsImporting ? 'Importing songs…' : 'Select Multiple .txt Files'}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 block">
                      File name = song title.
                    </span>
                    <input
                      type="file"
                      multiple
                      accept=".txt,text/plain"
                      disabled={lyricsImporting}
                      onChange={handleBatchLyricsImport}
                      className="hidden"
                    />
                  </div>
                </label>
              </div>

              {/* Church archive and legacy import */}
              <div className="settings-section-divider space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5" />
                  <span>Church data export and legacy import</span>
                </h4>

                {importStatus && (
                  <div
                    role={importStatus.success ? 'status' : 'alert'}
                    className={`p-3.5 rounded-xl border flex items-start gap-2 text-xs font-semibold ${
                      importStatus.success
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-300'
                        : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-300'
                    }`}
                  >
                    {importStatus.success ? (
                      <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    )}
                    <span>{importStatus.message}</span>
                  </div>
                )}

                {backupDownload && <a className="ui-primary mb-3 inline-flex items-center gap-2" href={backupDownload.url} download={backupDownload.name}><Download className="h-4 w-4" />Download export</a>}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <button
                    type="button"
                    onClick={handleExportBackup}
                    disabled={isExporting || isImporting}
                    className="data-tool-action"
                  >
                    <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 shrink-0">
                      <Download className="w-5 h-5 text-indigo-600" />
                    </div>
                    <div>
                      <span className="text-sm font-bold text-slate-900 dark:text-white block">
                        Export church data (JSON)
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 block">
                        Includes selected church records, recordings, and outlines. Excludes sign-in credentials, private notes, and notifications.
                      </span>
                    </div>
                  </button>

                  <label className={`data-tool-action ${isImporting ? 'opacity-50 pointer-events-none' : ''}`}>
                    <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 shrink-0">
                      {isImporting ? (
                        <RefreshCw className="w-5 h-5 text-emerald-600 animate-spin" />
                      ) : (
                        <Upload className="w-5 h-5 text-emerald-600" />
                      )}
                    </div>
                    <div className="flex-1">
                      <span className="text-sm font-bold text-slate-900 dark:text-white block">
                        {isImporting ? 'Importing…' : 'Import legacy JSON'}
                      </span>

                      <input
                        type="file"
                        accept=".json,application/json"
                        disabled={isImporting || isExporting}
                        onChange={handleImportBackup}
                        className="hidden"
                      />
                    </div>
                  </label>
                </div>
              </div>

              <details className="settings-section-divider group">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 font-semibold">Advanced tools<ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" /></summary>
                <div className="space-y-4 pt-4">
                  <div className="space-y-3"><h4 className="text-sm font-semibold">Migration prompt (.md)</h4><div className="flex flex-wrap gap-2">
                    <button type="button" onClick={handleDownloadPromptMd} className="ui-secondary"><Download className="h-4 w-4" />Download .md</button>
                    <button type="button" onClick={handleCopyPromptText} className="ui-secondary">{copiedPrompt ? <SuccessIcon className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copiedPrompt ? 'Copied' : 'Copy prompt'}</button>
                  </div></div>
                </div>
              </details>
            </div>
          )}
        </div>
      )}

      {/* Container 6: Supabase Realtime Connection & Status */}
      {statusObj && (
        <div hidden={settingsSection !== 'connection'} className="ui-settings-panel bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden transition-all">
          <div

            className="p-4 sm:p-5 flex items-center justify-between gap-3 cursor-pointer select-none group hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
          >
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900 shrink-0">
                <Database className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                    Supabase Database Connection
                  </h3>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Realtime Active
                  </span>
                </div>
              </div>
            </div>

            <div className="p-1 rounded-lg text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200 transition-all">
              <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isSyncLogsCollapsed ? '' : 'rotate-180'}`} />
            </div>
          </div>

          {!isSyncLogsCollapsed && (
            <div className="p-4 sm:p-5 pt-0 space-y-4 border-t border-slate-100 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <div className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                  <span>Realtime listeners connected to authoritative Supabase tables.</span>
                </div>

                {handleOpenStatusModal && (
                  <button
                    type="button"
                    onClick={handleOpenStatusModal}
                    className="px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 border border-indigo-200/80 dark:border-indigo-800/60 text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs transition-colors"
                  >
                    <Radio className="w-3.5 h-3.5" />
                    <span>Open Live Sync Monitor</span>
                  </button>
                )}
              </div>

              {/* Compact Collection Sync List */}
              {statusObj.collectionLogs && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {Object.entries(statusObj.collectionLogs).map(([tbl, log]: [string, any]) => {
                    const timeDisplay = log.lastSyncTimestamp
                      ? new Date(log.lastSyncTimestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })
                      : 'Connected';

                    return (
                      <div
                        key={tbl}
                        className="p-3 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <span className="text-xs font-bold text-slate-900 dark:text-white block truncate">
                            {log.displayName || tbl}
                          </span>
                          <span className="text-[10px] text-slate-400 dark:text-slate-500 font-mono">
                            /{tbl}
                          </span>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="flex items-center justify-end gap-1 text-[11px] font-bold text-slate-800 dark:text-slate-200">
                            <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
                            <span>{timeDisplay}</span>
                          </div>
                          <span className="text-[9px] uppercase tracking-wider font-semibold text-slate-400 dark:text-slate-500">
                            Synced
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {!settingsSection && <div className="pt-6 border-t border-slate-200 dark:border-slate-800">
        <button type="button" onClick={onSignOut} className="ui-secondary text-rose-700 dark:text-rose-300"><LogOut className="w-5 h-5" />Sign out</button>
      </div>}

      {/* Migration Prompt Modal */}
      {showPromptModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 w-full max-w-3xl max-h-[85vh] rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <FileText className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                <h3 className="font-bold text-slate-900 dark:text-white text-base">
                  AI Studio Migration Prompt & Specification
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPromptModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 flex-1 overflow-y-auto font-mono text-xs text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-950/50 whitespace-pre-wrap selection:bg-purple-500 selection:text-white">
              {MIGRATION_PROMPT_TEXT}
            </div>
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex items-center justify-end space-x-2">
              <button
                type="button"
                onClick={handleCopyPromptText}
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold flex items-center space-x-1.5 transition-colors cursor-pointer"
              >
                {copiedPrompt ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Copied to Clipboard!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>Copy Entire Prompt</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleDownloadPromptMd}
                className="px-4 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold flex items-center space-x-1.5 transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Download .md</span>
              </button>
              <button
                type="button"
                onClick={() => setShowPromptModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
