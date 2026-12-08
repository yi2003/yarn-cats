import './styles/main.css';
import { inject } from '@vercel/analytics';
import { YarnCatsApp } from './ui/app';

inject();

const appRoot = document.getElementById('app');
if (appRoot) {
  new YarnCatsApp(appRoot);
}
