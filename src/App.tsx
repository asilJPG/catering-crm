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
  BanknotesIcon,
  BookOpenIcon,
  BuildingStorefrontIcon,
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
  PhotoIcon,
  PlusIcon,
  RectangleGroupIcon,
  RectangleStackIcon,
  ShieldCheckIcon,
  SparklesIcon,
  Squares2X2Icon,
  ClipboardDocumentListIcon,
  FolderIcon,
  IdentificationIcon,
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
import Profile from './pages/Profile';
import Portfolio from './pages/Portfolio';
import Access from './pages/Access';
import Dashboard from './pages/Dashboard';
import Orders from './pages/Orders';
import Events from './pages/Events';
import EventDetail from './pages/EventDetail';
import EventWizard from './pages/EventWizard';
import CatalogTerms from './pages/CatalogTerms';
import Catalog from './pages/Catalog';
import Clients from './pages/Clients';
import Staff from './pages/Staff';
import ClientDetail from './pages/ClientDetail';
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

  // Какая папка открыта по умолчанию — та, где лежит текущая страница.
  const ordersActive =
    isAt('/orders') ||
    (isAt('/events') && pathname !== '/events/new') ||
    isAt('/calendar') ||
    isAt('/clients');
  const stockActive = isAt('/stock', true) || isAt('/stock');
  const financeActive = isAt('/finance');
  const catalogActive = isAt('/catalog') || isAt('/staff');

  return (
    <SideNav
      collapsible
      className="ayyom-sidenav"
      footer={
        <SideNavSection title="Аккаунт" isHeaderHidden>
          <SideNavItem
            label={user.name}
            icon={UserCircleIcon}
            href="/profile"
            isSelected={isAt('/profile')}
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
        {can.has('events') ? (
          <SideNavItem
            label="Новое мероприятие"
            icon={PlusIcon}
            href="/events/new"
            isSelected={pathname === '/events/new'}
          />
        ) : null}
        {item('Главная', HomeIcon, '/')}
        {can.has('tasks') ? (
          <SideNavItem
            label="Задачи"
            icon={CheckCircleIcon}
            href="/tasks"
            isSelected={isAt('/tasks')}
            endContent={
              openTasks > 0 ? <Badge variant="error" label={String(openTasks)} /> : undefined
            }
          />
        ) : null}
        {can.has('notes') ? item('Заметки', DocumentTextIcon, '/notes') : null}
      </SideNavSection>

      <SideNavSection title="Разделы" isHeaderHidden>
        <SideNavItem
          label="Заказы"
          icon={RectangleStackIcon}
          collapsible={{defaultIsCollapsed: !ordersActive}}
        >
          {can.has('orders') ? (
            <SideNavItem
              label="Онлайн-заявки"
              icon={InboxArrowDownIcon}
              href="/orders"
              isSelected={isAt('/orders')}
              endContent={
                newOrders > 0 ? <Badge variant="info" label={String(newOrders)} /> : undefined
              }
            />
          ) : null}
          {can.has('events') ? (
            <SideNavItem
              label={can.viewAllEvents ? 'Все заказы' : 'Мои заказы'}
              icon={CalendarDaysIcon}
              href="/events"
              isSelected={isAt('/events') && pathname !== '/events/new'}
            />
          ) : null}
          {can.has('calendar') ? item('Календарь', CalendarIcon, '/calendar') : null}
          {can.has('clients') ? item('Клиенты', UsersIcon, '/clients') : null}
        </SideNavItem>

        <SideNavItem
          label="Склад"
          icon={BuildingStorefrontIcon}
          collapsible={{defaultIsCollapsed: !stockActive}}
        >
          {can.has('stock') ? item('Остатки', ArchiveBoxIcon, '/stock', true) : null}
          {can.has('stockPurchase')
            ? item('Что закупить', ClipboardDocumentListIcon, '/stock/purchase')
            : null}
          {can.has('stockReceipt') ? item('Приход товара', TruckIcon, '/stock/receipts') : null}
          {can.has('stockWriteoff') ? item('Списание', MinusCircleIcon, '/stock/writeoffs') : null}
          {can.has('stockJournal')
            ? item('История движения', ArrowsRightLeftIcon, '/stock/journal')
            : null}
        </SideNavItem>

        {can.viewMoney ? (
          <SideNavItem
            label="Деньги"
            icon={BanknotesIcon}
            collapsible={{defaultIsCollapsed: !financeActive}}
          >
            {can.has('financeIncome') ? item('Доходы', ArrowDownTrayIcon, '/finance/income') : null}
            {can.has('financeExpense')
              ? item('Расходы', ArrowUpTrayIcon, '/finance/expenses')
              : null}
            {can.has('financeReport') ? item('Статистика', ChartBarIcon, '/finance/report') : null}
            {can.has('financeCategories') ? item('Статьи', TagIcon, '/finance/categories') : null}
          </SideNavItem>
        ) : null}

        <SideNavItem
          label="Каталог"
          icon={RectangleGroupIcon}
          collapsible={{defaultIsCollapsed: !catalogActive}}
        >
          {item('Блюда', BookOpenIcon, '/catalog/menu')}
          {can.has('catalogProducts')
            ? item('Продукты', ShoppingBagIcon, '/catalog/products')
            : null}
          {item('Мебель и посуда', CubeIcon, '/catalog/rental')}
          {item('Персонал и услуги', UserGroupIcon, '/catalog/services')}
          {can.has('staff') ? item('Персонал', IdentificationIcon, '/staff') : null}
          {item('Комплекты', Squares2X2Icon, '/catalog/kits')}
          {item('Папки каталога', FolderIcon, '/catalog/categories')}
          {item('Единицы измерения', ScaleIcon, '/catalog/units')}
          {can.has('portfolio') ? item('Портфолио сайта', PhotoIcon, '/catalog/portfolio') : null}
        </SideNavItem>

        {can.manageUsers ? item('Сотрудники', KeyIcon, '/users') : null}
        {can.manageUsers ? item('Права доступа', ShieldCheckIcon, '/users/access') : null}
      </SideNavSection>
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
              <Route path="/orders" element={allowed(can.has('orders'), <Orders />)} />
              <Route path="/calendar" element={allowed(can.has('calendar'), <Calendar />)} />
              <Route path="/events" element={allowed(can.has('events'), <Events />)} />
              <Route
                path="/events/new"
                element={allowed(can.has('events'), <EventWizard key="new" />)}
              />
              <Route
                path="/events/:eventId"
                element={allowed(can.has('events'), <EventDetail />)}
              />
              <Route
                path="/events/:eventId/edit"
                element={allowed(can.has('events'), <EventWizard key="edit" />)}
              />
              <Route path="/catalog" element={<Navigate to="/catalog/menu" replace />} />
              <Route path="/catalog/menu" element={<Catalog key="menu" section="menu" />} />
              <Route
                path="/catalog/products"
                element={allowed(
                  can.has('catalogProducts'),
                  <Catalog key="products" section="products" />,
                )}
              />
              <Route path="/catalog/rental" element={<Catalog key="rental" section="rental" />} />
              <Route
                path="/catalog/services"
                element={<Catalog key="services" section="services" />}
              />
 
              <Route
                path="/catalog/portfolio"
                element={allowed(can.has('portfolio'), <Portfolio />)}
              />
              <Route path="/catalog/kits" element={<Catalog key="kits" section="kits" />} />
              <Route
                path="/catalog/categories"
                element={<CatalogTerms key="category" type="category" />}
              />
              <Route path="/catalog/units" element={<CatalogTerms key="unit" type="unit" />} />
              <Route path="/stock" element={allowed(can.has('stock'), <StockBalance />)} />
              <Route
                path="/stock/purchase"
                element={allowed(can.has('stockPurchase'), <Purchase />)}
              />
              <Route
                path="/stock/receipts"
                element={allowed(
                  can.has('stockReceipt'),
                  <StockDocs key="receipt" kind="receipt" />,
                )}
              />
              <Route
                path="/stock/writeoffs"
                element={allowed(
                  can.has('stockWriteoff'),
                  <StockDocs key="writeoff" kind="writeoff" />,
                )}
              />
              <Route
                path="/stock/journal"
                element={allowed(can.has('stockJournal'), <StockJournal />)}
              />
              <Route
                path="/finance/income"
                element={allowed(
                  can.has('financeIncome'),
                  <Operations key="income" kind="income" />,
                )}
              />
              <Route
                path="/finance/expenses"
                element={allowed(
                  can.has('financeExpense'),
                  <Operations key="expense" kind="expense" />,
                )}
              />
              <Route
                path="/finance/report"
                element={allowed(can.has('financeReport'), <FinanceReport />)}
              />
              <Route
                path="/finance/categories"
                element={allowed(can.has('financeCategories'), <Categories />)}
              />
              <Route path="/clients" element={allowed(can.has('clients'), <Clients />)} />
              <Route path="/clients/:clientId" element={allowed(can.has('clients'), <ClientDetail />)} />
              <Route path="/staff" element={allowed(can.has('staff'), <Staff />)} />
              <Route path="/tasks" element={allowed(can.has('tasks'), <Tasks />)} />
              <Route path="/notes" element={allowed(can.has('notes'), <Notes />)} />
              <Route path="/profile" element={<Profile />} />
              <Route path="/users" element={allowed(can.manageUsers, <Users />)} />
              <Route path="/users/access" element={allowed(can.manageUsers, <Access />)} />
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
