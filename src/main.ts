import './style.css';
import { App } from './app';

const app = new App();
app.start();

(window as unknown as { __CRIMSON__: App }).__CRIMSON__ = app;
