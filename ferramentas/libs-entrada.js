import {unzipSync, zipSync, strToU8} from 'fflate';
import geomagnetism from 'geomagnetism';
window.Libs = { unzipSync, zipSync, strToU8,
  declinacao(lat, lon){ return geomagnetism.model(new Date(), {allowOutOfBoundsModel:true}).point([lat, lon]).decl; } };
