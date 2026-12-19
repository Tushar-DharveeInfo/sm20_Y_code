
import { createRoot } from 'react-dom/client'
import './index.css'

import { App } from './App';
import { installGlobalUnauthorizedInterceptor } from './component/shared/allcommon/basic/FnNotifyUnauthorized';

installGlobalUnauthorizedInterceptor();

createRoot(document.getElementById('root')!).render(<App />);
