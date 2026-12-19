import { Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/AppLayout';
import { HistoryPage } from './pages/HistoryPage';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { ProfilePage } from './pages/ProfilePage';
import { ResultPage } from './pages/ResultPage';
import { SettingsPage } from './pages/SettingsPage';
import { SetupPage } from './pages/SetupPage';
import { WorkoutPage } from './pages/WorkoutPage';

export function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/history" element={<HistoryPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/result/:id" element={<ResultPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
      <Route path="/setup/:mode" element={<SetupPage />} />
      <Route path="/workout/:mode" element={<WorkoutPage />} />
    </Routes>
  );
}
