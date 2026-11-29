import './styles/main.css';
import { YarnCatsApp } from './ui/app';

const appRoot = document.getElementById('app');
if (appRoot) {
  new YarnCatsApp(appRoot);
}
