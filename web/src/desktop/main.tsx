import { createRoot } from 'react-dom/client';
import '../ui/base.css';
import { Desktop } from './Desktop.tsx';

createRoot(document.getElementById('root')!).render(<Desktop />);
