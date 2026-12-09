// Built-in Gemini and YouTube keys, so the app works for anyone without setting anything up. They are tried after your own key
// and backups, and the next one takes over when one hits its limit. Kept scrambled so they are not plain text.
// Shared by the browser (js/ai.js) and the nightly content job (tools/factory.mjs).
const P = [["B1NcT8QGb:SxWljeS{","yVccvp6M6v[tex6m5.","qmm9w.zK7OS9cB/RB"],["BKeYPzg[c{FW97V31P","GOjgnKhBeRCj5iNsT{","Wg{l4CoM7OS9cB/RB"],["RHEJB{41mvhrFEJOEg","Pm`TDPgfOvqS1hVPX[","O1{UvnvK7OS9cB/RB"]];
const un = p => [...p.join("")].map(c => String.fromCharCode(c.charCodeAt(0) - 1)).reverse().join("");
export const builtinKeys = () => P.map(un);
// YouTube Data API keys (channels, search, views and lengths), first one first.
const Y = [["5ugSe1OQFL7bz","jVZ:mw{N4pHB{","61RkbQBzTb{JB"],["5{.59hrrSGL5J","IU7DkNM8`N1py","reY3ZdBzTb{JB"]];
export const youtubeKeys = () => Y.map(un);
