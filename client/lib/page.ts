import type { DashboardData, PageName } from '../../shared/types';

export interface GamePageProps {
  dashboard: DashboardData;
  onDashboard: (dashboard: DashboardData) => void;
  refresh: () => Promise<void>;
  notify: (message: string, tone?: 'success' | 'error') => void;
  openArtwork: (artworkId: string) => void;
  navigate: (page: PageName) => void;
  selectedPropertyId: string;
  onSelectProperty: (propertyId: string) => void;
}
