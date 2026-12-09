const fs = require('fs');
const s = fs.readFileSync('FD_Manager_Nepal.html', 'utf8');
const lines = s.split('\n');
console.log('total lines:', lines.length);
const pats = [
  /class="tabs"/, /data-t="/, /id="(list|add|insights|settings|modal|reports|quick)[^"]*"/,
  /^function |^const \w+ ?=|^let \w+ ?=|^var \w+ ?=/,
  /tabs button|querySelector\('\.tabs|dataset\.t\b/,
  /xlsx|XLSX|jsPDF|jspdf|exportExcel|toWorkbook|download/
];
lines.forEach((l, i) => {
  if (l.length > 220) return;
  if (pats.some(p => p.test(l))) console.log(String(i + 1).padStart(5), l.trim().slice(0, 170));
});
