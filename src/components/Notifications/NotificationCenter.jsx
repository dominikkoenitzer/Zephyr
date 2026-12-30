import { useRef } from 'react';
import { Bell, Settings, CheckCheck } from 'lucide-react';
import { Button } from '../ui/button';
import NotificationItem from './NotificationItem';
import { notificationService } from '../../services/notificationService';
import { useGoTo } from '../../hooks/useGoTo';
import { useStoreValue } from '../../hooks/useStore';
import { ignoreHeldEnter } from '../../lib/utils';
import { localStorageService } from '../../services/localStorage';
import { tasksViewHref } from '../../lib/dashboard';
import { bucketOf, todayKey } from '../../lib/taskFilters';

// The list view that shows a task under each heading.
const VIEW_OF_BUCKET = {
  overdue: 'overdue',
  today: 'today',
  tomorrow: 'upcoming',
  week: 'upcoming',
  later: 'upcoming',
  undated: 'undated',
};

// A path the app itself writes, such as /tasks; a backup can bring in any text, also the address of another site.
const appPath = (path) => (typeof path === 'string' && /^\/[a-z]*$/.test(path) ? path : '/');

const readNotifications = () => notificationService.getNotifications();
const readSettings = () => notificationService.getSettings();

const NotificationCenter = ({ id, onClose }) => {
  // Live like the bell badge: every save in the service broadcasts a change,
  // so a reminder that arrives while the panel is open shows at once.
  const [notifications] = useStoreValue(readNotifications);
  const [settings] = useStoreValue(readSettings);
  const navigate = useGoTo();
  const panelRef = useRef(null);
  const settingsRef = useRef(null);

  const handleRead = (notificationId) => {
    notificationService.markAsRead(notificationId);
  };

  // Both buttons go with what they act on; focus stays in the panel instead
  // of falling to the page behind it.
  const handleDelete = (notificationId) => {
    const from = document.activeElement;
    const all = [...(panelRef.current?.querySelectorAll('[data-notification-delete]') ?? [])];
    const at = all.indexOf(from);
    const next = at >= 0 ? all[at + 1] || all[at - 1] : null;
    notificationService.deleteNotification(notificationId);
    if (at >= 0) (next || settingsRef.current)?.focus();
  };

  const handleMarkAllRead = () => {
    notificationService.markAllAsRead();
    settingsRef.current?.focus();
  };

  const handleNotificationClick = (notification) => {
    if (notification.action && notification.action.type === 'navigate') {
      // A reminder opens the view its task is in now, as a dashboard card does, so a remembered filter cannot hide it.
      const taskId = notification.metadata?.taskId;
      const task = notification.action.path === '/tasks' && taskId
        ? localStorageService.getTasks().find((t) => t.id === taskId && !t.completed)
        : null;
      navigate(task ? tasksViewHref(VIEW_OF_BUCKET[bucketOf(task, todayKey())]) : appPath(notification.action.path));
      onClose();
    }
  };

  const unreadNotifications = notifications.filter(n => !n.read);
  const earlierNotifications = notifications.filter(n => n.read);
  const unreadCount = unreadNotifications.length;
  // The empty panel names only what its switches still let arrive.
  const tasksOn = notificationService.allows('task', settings);
  const timerOn = notificationService.allows('timer', settings);
  const emptyText = tasksOn && timerOn
    ? 'Reminders about due tasks and finished sessions show up here.'
    : tasksOn
      ? 'Reminders about due tasks show up here.'
      : timerOn
        ? 'Finished sessions show up here.'
        : 'Notifications are off in Settings.';

  return (
    <div
      id={id}
      ref={panelRef}
      data-notification-panel=""
      className="absolute top-full right-0 z-50 mt-3 flex max-h-[max(11rem,calc(100dvh-10.5rem))] w-[calc(100vw-1.5rem)] max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-3xl bg-popover shadow-(--shadow-overlay) sm:max-h-[clamp(11rem,calc(100dvh-10.5rem),600px)] sm:w-96 sm:max-w-96"
    >
      <div className="flex items-center justify-between px-5 pb-3 pt-5">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
                    <h3 className="truncate text-[17px] font-semibold tracking-[-0.015em] text-foreground">Notifications</h3>
          {unreadCount > 0 && (
            <span className="px-1.5 sm:px-2 py-0.5 text-[10px] sm:text-xs font-medium bg-primary text-primary-foreground rounded-full shrink-0">
              {unreadCount}
            </span>
          )}
        </div>
        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          {unreadCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleMarkAllRead}
              aria-label="Mark all read"
              className="h-7 sm:h-8 px-1.5 sm:px-2 text-[10px] sm:text-xs"
            >
              <CheckCheck className="h-3 w-3 sm:h-3.5 sm:w-3.5 mr-0.5 sm:mr-1" />
              <span className="hidden sm:inline">Mark all read</span>
              <span className="sm:hidden">All</span>
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => {
              navigate('/settings');
              onClose();
            }}
            ref={settingsRef}
            onKeyDown={ignoreHeldEnter}
            aria-label="Notification settings"
            className="h-7 w-7 sm:h-8 sm:w-8"
          >
            <Settings className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          </Button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {notifications.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 sm:py-12 px-3 sm:px-4">
            <Bell className="h-8 w-8 sm:h-12 sm:w-12 text-muted-foreground mb-2 sm:mb-3 opacity-50" />
            <p className="text-xs sm:text-sm font-medium text-foreground mb-0.5 sm:mb-1">No notifications</p>
            <p className="text-[10px] sm:text-xs text-muted-foreground text-center px-2">
              {emptyText}
            </p>
          </div>
        ) : (
          <div className="p-1.5 sm:p-2 space-y-0.5 sm:space-y-1">
            {unreadNotifications.length > 0 && (
              <>
                {unreadNotifications.map(notification => (
                  <NotificationItem
                    key={notification.id}
                    notification={notification}
                    onRead={handleRead}
                    onDelete={handleDelete}
                    onClick={handleNotificationClick}
                  />
                ))}
                {earlierNotifications.length > 0 && (
                  <div className="mt-2 pt-2">
                    <div className="px-3 py-1 text-[12px] font-semibold text-muted-foreground">
                      Earlier
                    </div>
                  </div>
                )}
              </>
            )}
            {earlierNotifications.map(notification => (
              <NotificationItem
                key={notification.id}
                notification={notification}
                onRead={handleRead}
                onDelete={handleDelete}
                onClick={handleNotificationClick}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default NotificationCenter;

