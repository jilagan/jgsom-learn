import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { SessionProvider, useSession } from './lib/session'
import { sb, must } from './lib/supabase'
import { Shell, Loading, useAsync } from './components/ui'
import { Login, MfaChallenge, NoAccess, Consent } from './pages/Login'
import { Home } from './pages/Home'
import { CohortLayout, CourseTab, AnnouncementsTab, PeopleTab, MyGradesTab, GradebookTab } from './pages/Cohort'
import { ScheduleTab, EnrollmentTab } from './pages/CohortAdmin'
import { ItemPage } from './pages/Item'
import { Account, Certificate } from './pages/Account'
import { AdminLayout, ProgramsAdmin, CohortsAdmin, PeopleAdmin, OrgsAdmin, CentersAdmin, AuditAdmin } from './pages/admin/Admin'
import { ProgramEditor } from './pages/admin/ProgramEditor'

function Gate() {
  const { session, me, loading, needsMfa, isManager, enrolled } = useSession()
  const org = useAsync(async () => (me?.org_id ? await must(sb.from('lms_orgs').select('name,brand_color').eq('id', me.org_id).single()) : null), [me?.org_id])
  if (loading) return <Loading />
  if (!session) return <Login />
  if (needsMfa) return <MfaChallenge />
  if (!me) return <NoAccess />
  if (!me.consent_at) return <Consent />
  const o: any = org.data
  const plain = (el: React.ReactNode) => <Shell brand={o?.brand_color} orgName={o?.name}>{el}</Shell>
  return (
    <Routes>
      <Route path="/" element={isManager && !enrolled ? <Navigate to="/admin" replace /> : plain(<Home />)} />
      <Route path="/account" element={plain(<Account />)} />
      <Route path="/c/:cid" element={<CohortLayout />}>
        <Route index element={<CourseTab />} />
        <Route path="i/:iid" element={<ItemPage />} />
        <Route path="announcements" element={<AnnouncementsTab />} />
        <Route path="people" element={<PeopleTab />} />
        <Route path="grades" element={<MyGradesTab />} />
        <Route path="gradebook" element={<GradebookTab />} />
        <Route path="schedule" element={<ScheduleTab />} />
        <Route path="enrollment" element={<EnrollmentTab />} />
        <Route path="certificate" element={<Certificate />} />
      </Route>
      {isManager && (
        <>
          <Route path="/admin" element={plain(<AdminLayout />)}>
            <Route index element={<ProgramsAdmin />} />
            <Route path="cohorts" element={<CohortsAdmin />} />
            <Route path="people" element={<PeopleAdmin />} />
            <Route path="orgs" element={<OrgsAdmin />} />
            <Route path="centers" element={<CentersAdmin />} />
            <Route path="audit" element={<AuditAdmin />} />
          </Route>
          <Route path="/admin/programs/:pid" element={plain(<div className="wrap"><ProgramEditor /></div>)} />
        </>
      )}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export function App() {
  return (
    <SessionProvider>
      <HashRouter><Gate /></HashRouter>
    </SessionProvider>
  )
}
