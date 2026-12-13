import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import AuthProvider from './auth/AuthProvider.tsx'
import CheckEmailPage from './auth/CheckEmailPage.tsx'
import ConfirmEmailPage from './auth/ConfirmEmailPage.tsx'
import RequireAuth from './auth/RequireAuth.tsx'
import SignInPage from './auth/SignInPage.tsx'
import SignUpPage from './auth/SignUpPage.tsx'
import { useAuth } from './auth/useAuth.ts'
import CreditsFooter from './components/CreditsFooter.tsx'
import Layout from './components/Layout.tsx'
import WakeBanner from './components/WakeBanner.tsx'
import FeedPage from './feed/FeedPage.tsx'
import FriendsPage from './friends/FriendsPage.tsx'
import MyProjectsPage from './my/MyProjectsPage.tsx'
import ContributePage from './projects/ContributePage.tsx'
import NewProjectPage from './projects/NewProjectPage.tsx'
import { ApiProjectRoute, DemoProjectRoute } from './projects/projectRoutes.tsx'
import SkillsPage from './skills/SkillsPage.tsx'
import WelcomePage from './welcome/WelcomePage.tsx'

/**
 * The signed-in shell. A signed-out visitor at home sees Welcome instead; any
 * other page sends them to sign in and back.
 */
function SignedInShell() {
  const { status } = useAuth()
  const { pathname } = useLocation()
  if (status === 'signedOut' && pathname === '/') {
    return (
      <>
        <WelcomePage />
        <CreditsFooter />
      </>
    )
  }
  return (
    <RequireAuth>
      <Layout />
    </RequireAuth>
  )
}

/** The app's routes. The router comes from main.tsx (or the test harness). */
export default function App() {
  return (
    <Routes>
      {/* The demo uses made-up data, so it needs neither the server nor a sign-in. */}
      <Route path="/demo/project" element={<DemoProjectRoute />} />
      <Route
        path="*"
        element={
          // Nothing else talks to the API until the server is awake.
          <WakeBanner>
            <AuthProvider>
              <Routes>
                {/* Signed-out pages credit the icons too; Layout does it for the rest. */}
                <Route
                  element={
                    <>
                      <Outlet />
                      <CreditsFooter />
                    </>
                  }
                >
                  <Route path="/signin" element={<SignInPage />} />
                  <Route path="/signup" element={<SignUpPage />} />
                  <Route path="/check-email" element={<CheckEmailPage />} />
                  <Route path="/confirm-email" element={<ConfirmEmailPage />} />
                </Route>
                <Route element={<SignedInShell />}>
                  <Route index element={<FeedPage />} />
                  <Route path="/recordings" element={<Navigate to="/" replace />} />
                  <Route path="/skills" element={<SkillsPage />} />
                  <Route path="/projects/new" element={<NewProjectPage />} />
                  <Route path="/projects/:id" element={<ApiProjectRoute />} />
                  <Route path="/my" element={<MyProjectsPage />} />
                  <Route path="/projects/:id/contribute" element={<ContributePage />} />
                  <Route path="/friends" element={<FriendsPage />} />
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </AuthProvider>
          </WakeBanner>
        }
      />
    </Routes>
  )
}
