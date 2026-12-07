import './build-sandbox.mjs';
import {buildOcrAssets} from './build-ocr.mjs';
import {buildMacConnector} from './build-mac-connector.mjs';
await Promise.all([buildOcrAssets(),buildMacConnector()]);
