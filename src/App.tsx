import type {ComponentProps, ReactElement} from 'react';
import {Link as RouterLink, Navigate, Route, Routes, useLocation} from 'react-router-dom';
import {Theme} from '@astryxdesign/core/theme';
import {InternationalizationProvider} from '@astryxdesign/core/i18n';
import ruRU from '@astryxdesign/core/locales/ru-RU.generated.js';
import {LinkProvider} from '@astryxdesign/core/Link';
import {AppShell} from '@astryxdesign/core/AppShell';
import {SideNav, SideNavHeading, SideNavItem, SideNavSection} from '@astryxdesign/core/SideNav';
import {Icon} from '@astryxdesign/core/Icon';
import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Center} from '@astryxdesign/core/Center';
import {Spinner} from '@astryxdesign/core/Spinner';
import type {IconType} from '@astryxdesign/core/Icon';
import {ayyomTheme} from './theme/ayyom';
import {
  ArchiveBoxIcon,
  ArrowDownTrayIcon,
  ArrowRightStartOnRectangleIcon,
  ArrowUpTrayIcon,
  ArrowsRightLeftIcon,
  BookOpenIcon,
  CalendarDaysIcon,
  CalendarIcon,
  ChartBarIcon,
  CheckCircleIcon,
  CubeIcon,
  DocumentTextIcon,
  HomeIcon,
  InboxArrowDownIcon,
  KeyIcon,
  MinusCircleIcon,
  PlusIcon,
  SparklesIcon,
  Squares2X2Icon,
  ClipboardDocumentListIcon,
  FolderIcon,
  ScaleIcon,
  ShoppingBagIcon,
  TagIcon,
  TruckIcon,
  UserCircleIcon,
  UserGroupIcon,
  UsersIcon,
} from '@heroicons/react/24/outline';
import {AuthProvider, useAuth, useCurrentUser} from './lib/auth';
import {ROLE_LABEL} from './lib/permissions';
import {StoreProvider, useStore} from './lib/store';
import Calendar from './pages/Calendar';
import Estimate from './pages/Estimate';
import Login from './pages/Login';
import Users from './pages/Users';
import Dashboard from './pages/Dashboard';
import Orders from './pages/Orders';
import Events from './pages/Events';
import EventDetail from './pages/EventDetail';
import EventWizard from './pages/EventWizard';
import CatalogTerms from './pages/CatalogTerms';
import Catalog from './pages/Catalog';
import Clients from './pages/Clients';
import Tasks from './pages/Tasks';
import Notes from './pages/Notes';
import Categories from './pages/finance/Categories';
import FinanceReport from './pages/finance/Report';
import Operations from './pages/finance/Operations';
import PrintAct from './pages/PrintAct';
import Purchase from './pages/stock/Purchase';
import StockBalance from './pages/stock/StockBalance';
import StockDocs from './pages/stock/StockDocs';
import StockJournal from './pages/stock/StockJournal';

/** Astryx-ссылки передают `href`; для переходов без перезагрузки отдаём его роутеру. */
function AppLink({href, ...rest}: Omit<ComponentProps<typeof RouterLink>, 'to'> & {href?: string}) {
  if (!href || /^(https?:|mailto:|tel:)/.test(href)) {
    return <a href={href} {...rest} />;
  }
  return <RouterLink to={href} {...rest} />;
}

function Navigation() {
  const {pathname} = useLocation();
  const {orders, tasks} = useStore();
  const {user, can} = useCurrentUser();
  const {signOut} = useAuth();
  const newOrders = orders.filter(order => order.status === 'new').length;
  const openTasks = tasks.filter(task => !task.done).length;
  const isAt = (path: string, exact = false) =>
    exact || path === '/' ? pathname === path : pathname.startsWith(path);

  const item = (label: string, icon: IconType, href: string, exact = false) => (
    <SideNavItem label={label} icon={icon} href={href} isSelected={isAt(href, exact)} />
  );

  return (
    <SideNav
      collapsible
      className="ayyom-sidenav"
      footer={
        <SideNavSection title="Аккаунт" isHeaderHidden>
          <SideNavItem
            label={user.name}
            icon={UserCircleIcon}
            endContent={<Badge variant="neutral" label={ROLE_LABEL[user.role]} />}
          />
          <SideNavItem
            label="Выйти"
            icon={ArrowRightStartOnRectangleIcon}
            onClick={() => signOut()}
          />
        </SideNavSection>
      }
      header={
        <SideNavHeading
          heading="AYYOM"
          icon={
            <span className="ayyom-logo">
              <Icon icon={SparklesIcon} size="sm" />
            </span>
          }
          headingHref="/"
        />
      }
    >
      <SideNavSection title="Действия" isHeaderHidden>
        <SideNavItem
          label="Новое мероприятие"
          icon={PlusIcon}
          href="/events/new"
          isSelected={pathname === '/events/new'}
        />
        {item('Главная', HomeIcon, '/')}
      </SideNavSection>

      <SideNavSection title="Заказы">
        <SideNavItem
          label="Онлайн-заявки"
          icon={InboxArrowDownIcon}
          href="/orders"
          isSelected={isAt('/orders')}
          endContent={
            newOrders > 0 ? <Badge variant="info" label={String(newOrders)} /> : undefined
          }
        />
        <SideNavItem
          label={can.viewAllEvents ? 'Мероприятия' : 'Мои мероприятия'}
          icon={CalendarDaysIcon}
          href="/events"
          isSelected={isAt('/events') && pathname !== '/events/new'}
        />
        {item('Календарь', CalendarIcon, '/calendar')}
        {item('Клиенты', UsersIcon, '/clients')}
      </SideNavSection>

      <SideNavSection title="Работа">
        <SideNavItem
          label="Задачи"
          icon={CheckCircleIcon}
          href="/tasks"
          isSelected={isAt('/tasks')}
          endContent={
            openTasks > 0 ? <Badge variant="error" label={String(openTasks)} /> : undefined
          }
        />
        {item('Заметки', DocumentTextIcon, '/notes')}
      </SideNavSection>

      <SideNavSection title="Склад">
        {item('Остатки', ArchiveBoxIcon, '/stock', true)}
        {can.manageStock
          ? item('Что закупить', ClipboardDocumentListIcon, '/stock/purchase')
          : null}
        {can.manageStock ? item('Приход товара', TruckIcon, '/stock/receipts') : null}
        {can.manageStock ? item('Списание', MinusCircleIcon, '/stock/writeoffs') : null}
        {can.manageStock ? item('История движения', ArrowsRightLeftIcon, '/stock/journal') : null}
      </SideNavSection>

      {can.viewFinance ? (
        <SideNavSection title="Деньги">
          {item('Доходы', ArrowDownTrayIcon, '/finance/income')}
          {item('Расходы', ArrowUpTrayIcon, '/finance/expenses')}
          {item('Прибыль', ChartBarIcon, '/finance/report')}
          {item('Категории', TagIcon, '/finance/categories')}
        </SideNavSection>
      ) : null}

      <SideNavSection title="Каталог">
        {item('Блюда', BookOpenIcon, '/catalog/menu')}
        {can.manageStock ? item('Продукты', ShoppingBagIcon, '/catalog/products') : null}
        {item('Мебель и посуда', CubeIcon, '/catalog/rental')}
        {item('Персонал и услуги', UserGroupIcon, '/catalog/services')}
        {item('Комплекты', Squares2X2Icon, '/catalog/kits')}
        {item('Папки каталога', FolderIcon, '/catalog/categories')}
        {item('Единицы измерения', ScaleIcon, '/catalog/units')}
      </SideNavSection>

      {can.manageUsers ? (
        <SideNavSection title="Настройки">{item('Сотрудники', KeyIcon, '/users')}</SideNavSection>
      ) : null}
    </SideNav>
  );
}

function Shell() {
  const {can} = useCurrentUser();
  const {syncError, dismissSyncError} = useStore();
  const allowed = (ok: boolean, page: ReactElement) => (ok ? page : <Navigate to="/" replace />);

  return (
    <Routes>
      <Route path="/events/:eventId/estimate" element={<Estimate />} />
      <Route
        path="/print/finance/:docId"
        element={allowed(can.viewFinance, <PrintAct kind="finance" />)}
      />
      <Route
        path="/print/stock/:docId"
        element={allowed(can.manageStock, <PrintAct kind="stock" />)}
      />
      <Route
        path="*"
        element={
          <AppShell
            contentPadding={0}
            sideNav={<Navigation />}
            banner={
              syncError ? (
                <Banner
                  status="error"
                  title="Изменения не сохранены"
                  description={syncError}
                  onDismiss={dismissSyncError}
                />
              ) : undefined
            }
          >
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/orders" element={<Orders />} />
              <Route path="/calendar" element={<Calendar />} />
              <Route path="/events" element={<Events />} />
              <Route path="/events/new" element={<EventWizard key="new" />} />
              <Route path="/events/:eventId" element={<EventDetail />} />
              <Route path="/events/:eventId/edit" element={<EventWizard key="edit" />} />
              <Route path="/catalog" element={<Navigate to="/catalog/menu" replace />} />
              <Route path="/catalog/menu" element={<Catalog key="menu" section="menu" />} />
              <Route
                path="/catalog/products"
                element={allowed(can.manageStock, <Catalog key="products" section="products" />)}
              />
              <Route path="/catalog/rental" element={<Catalog key="rental" section="rental" />} />
              <Route
                path="/catalog/services"
                element={<Catalog key="services" section="services" />}
              />
              <Route path="/catalog/kits" element={<Catalog key="kits" section="kits" />} />
              <Route
                path="/catalog/categories"
                element={<CatalogTerms key="category" type="category" />}
              />
              <Route path="/catalog/units" element={<CatalogTerms key="unit" type="unit" />} />
              <Route path="/stock" element={<StockBalance />} />
              <Route path="/stock/purchase" element={allowed(can.manageStock, <Purchase />)} />
              <Route
                path="/stock/receipts"
                element={allowed(can.manageStock, <StockDocs key="receipt" kind="receipt" />)}
              />
              <Route
                path="/stock/writeoffs"
                element={allowed(can.manageStock, <StockDocs key="writeoff" kind="writeoff" />)}
              />
              <Route path="/stock/journal" element={allowed(can.manageStock, <StockJournal />)} />
              <Route
                path="/finance/income"
                element={allowed(can.viewFinance, <Operations key="income" kind="income" />)}
              />
              <Route
                path="/finance/expenses"
                element={allowed(can.viewFinance, <Operations key="expense" kind="expense" />)}
              />
              <Route path="/finance/report" element={allowed(can.viewFinance, <FinanceReport />)} />
              <Route
                path="/finance/categories"
                element={allowed(can.viewFinance, <Categories />)}
              />
              <Route path="/clients" element={<Clients />} />
              <Route path="/tasks" element={<Tasks />} />
              <Route path="/notes" element={<Notes />} />
              <Route path="/users" element={allowed(can.manageUsers, <Users />)} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </AppShell>
        }
      />
    </Routes>
  );
}

function Gate() {
  const {user, isLoading} = useAuth();
  if (isLoading) {
    return (
      <Center height="100%">
        <Spinner label="Загрузка" />
      </Center>
    );
  }
  // Экран входа — в тёмной теме, как первый экран лендинга AYYOM.
  if (!user) {
    return (
      <Theme theme={ayyomTheme} mode="dark">
        <div className="ayyom-login">
          <Login />
        </div>
      </Theme>
    );
  }
  return (
    <StoreProvider key={user.id}>
      <Shell />
    </StoreProvider>
  );
}

export default function App() {
  return (
    <InternationalizationProvider locale="ru-RU" messages={{'ru-RU': ruRU}}>
      <Theme theme={ayyomTheme} mode="light">
        <LinkProvider component={AppLink}>
          <AuthProvider>
            <Gate />
          </AuthProvider>
        </LinkProvider>
      </Theme>
    </InternationalizationProvider>
  );
}
