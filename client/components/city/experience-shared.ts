import type { CityDestination } from '../../../shared/city';
import type { DashboardData, PageName } from '../../../shared/types';

export interface CityDestinationExperienceProps {
  saveId: string;
  destination: CityDestination;
  dashboard: DashboardData;
  quality: 'high' | 'medium' | 'low';
  arrived: boolean;
  onClose: () => void;
  onDashboard: (dashboard: DashboardData) => void;
  notify: (message: string, tone?: 'success' | 'error') => void;
  navigate: (page: PageName) => void;
  onChanged?: () => void;
}
