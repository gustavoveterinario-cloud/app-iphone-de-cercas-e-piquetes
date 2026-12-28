import {unzipSync, zipSync, strToU8} from 'fflate';
import geomagnetism from 'geomagnetism';
import clip from 'polygon-clipping';
window.Libs = { unzipSync, zipSync, strToU8, clip,
  declinacao(lat, lon){ return geomagnetism.model(new Date(), {allowOutOfBoundsModel:true}).point([lat, lon]).decl; } };
