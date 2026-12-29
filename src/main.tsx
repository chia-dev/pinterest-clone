import '@fontsource-variable/familjen-grotesk/index.css'
import './styles.css'
import './lib/install'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import { Layout, MembersOnly } from './components/Layout'
import { ToastProvider } from './components/ui'
import { AuthProvider } from './lib/auth'
import { Activity } from './pages/Activity'
import { SignIn, SignUp, ForgotPassword, ResetPassword } from './pages/Account'
import { BoardPage } from './pages/Board'
import { CreatePin, EditPin } from './pages/PinEditor'
import { Home } from './pages/Home'
import { Crashed, NotFound } from './pages/NotFound'
import { PinPage } from './pages/Pin'
import { ProfilePage } from './pages/Profile'
import { SearchPage } from './pages/Search'
import { SettingsPage } from './pages/Settings'

const client = new QueryClient({ defaultOptions: { 
    // 'always' lets an offline load fail with a message instead of waiting silently
    queries: { staleTime: 60_000, retry: 1, networkMode: 'always' },
    mutations: { networkMode: 'always' },
   } })

const router = createBrowserRouter([
  {
    element: <Layout />,
    errorElement: <Crashed />,
    children: [
      { index: true, element: <Home /> },
      { path: 'search', element: <SearchPage /> },
      { path: 'pin/:id', element: <PinPage /> },
      { path: 'board/:id', element: <BoardPage /> },
      { path: 'u/:username', element: <ProfilePage /> },
      { path: 'sign-in', element: <SignIn /> },
      { path: 'sign-up', element: <SignUp /> },
      { path: 'forgot-password', element: <ForgotPassword /> },
      { path: 'reset-password', element: <ResetPassword /> },
      {
        element: <MembersOnly why="Sign in to continue." />,
        children: [
          { path: 'create', element: <CreatePin /> },
          { path: 'pin/:id/edit', element: <EditPin /> },
          { path: 'activity', element: <Activity /> },
          { path: 'settings', element: <SettingsPage /> },
        ],
      },
      { path: '*', element: <NotFound /> },
    ],
  },
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <AuthProvider>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
)
