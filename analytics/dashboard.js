import {analyticsConfig} from '../assets/analytics-config.js';
import {validMeasurementId} from '../assets/analytics-core.js';
const status=document.getElementById('connection-status');
if(validMeasurementId(analyticsConfig.measurementId)){
  status.textContent='Tracking configured · open Google Analytics to verify incoming data. This page does not fetch private reports.';
  status.classList.add('connected');
}else status.textContent='Not connected · waiting for your Google Analytics Measurement ID.';
