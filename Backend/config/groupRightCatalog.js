const fs = require('fs');
const path = require('path');

const groupsPagePath = path.resolve(__dirname, '../../Frontend/views/groups.html');
const groupsPage = fs.readFileSync(groupsPagePath, 'utf8');
const labels = new Map();
const labelPattern = /<label\b[^>]*\bfor=["']([^"']+)["'][^>]*>([\s\S]*?)<\/label>/gi;

for (const match of groupsPage.matchAll(labelPattern)) {
  const label = match[2].replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (label && !labels.has(match[1])) labels.set(match[1], label);
}

const rights = [];
const rightKeys = new Set();
const categoryByRight = new Map();
const inputPattern = /<input\b[^>]*>/gi;
const permissionTree = groupsPage.match(
  /<div\b(?=[^>]*\bid=["']permissionsTree["'])[^>]*>([\s\S]*?)<\/div>/i
);

if (!permissionTree) {
  throw new Error(`Group-right permissions tree was not found in ${groupsPagePath}`);
}

const itemStack = [];
for (const match of permissionTree[1].matchAll(/<\/li\s*>|<li\b[^>]*>|<input\b[^>]*>/gi)) {
  const tag = match[0];
  if (/^<\/li/i.test(tag)) {
    itemStack.pop();
    continue;
  }

  if (/^<li\b/i.test(tag)) {
    const item = {};
    item.root = itemStack.length > 0 ? itemStack[0].root : item;
    itemStack.push(item);
    continue;
  }

  const id = tag.match(/\bid=["']([^"']+)["']/i)?.[1];
  if (!id || id === 'groupActive' || itemStack.length === 0) continue;

  const rootItem = itemStack[0].root;
  if (itemStack.length === 1 && !rootItem.key) rootItem.key = id;
  if (rootItem.key && !categoryByRight.has(id)) categoryByRight.set(id, rootItem.key);
}

for (const match of groupsPage.matchAll(inputPattern)) {
  const tag = match[0];
  if (!/\btype=["']checkbox["']/i.test(tag)) continue;

  const id = tag.match(/\bid=["']([^"']+)["']/i)?.[1];
  if (!id || id === 'groupActive' || rightKeys.has(id)) continue;

  const categoryKey = categoryByRight.get(id);
  const category = labels.get(categoryKey);
  if (!category) {
    throw new Error(`No Group Rights category was found for permission "${id}"`);
  }

  rightKeys.add(id);
  rights.push({ key: id, label: labels.get(id) || id, category });
}

if (rights.length === 0) {
  throw new Error(`No group-right permissions were found in ${groupsPagePath}`);
}

module.exports = rights;
