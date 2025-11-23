import express from 'express';
import { readdir, stat, mkdir, readFile, writeFile, unlink } from 'fs/promises';
import { join, extname, basename, dirname } from 'path';
import { existsSync } from 'fs';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

const app = express();
app.use(express.json());

const PORT = 3030;
const LIBRARY_PATH = process.env.LIBRARY_PATH || '/library';
const THUMB_BASE_PATH = '/config/thumbnails';
const COVER_PREFS_FILE = '/config/cover-preferences.json';

await mkdir(THUMB_BASE_PATH, { recursive: true });

// Load cover preferences
let coverPreferences = {};
try {
  if (existsSync(COVER_PREFS_FILE)) {
    const data = await readFile(COVER_PREFS_FILE, 'utf8');
    coverPreferences = JSON.parse(data);
  }
} catch (err) {
  console.log('No cover preferences file found, starting fresh');
}

async function saveCoverPreferences() {
  try {
    await writeFile(COVER_PREFS_FILE, JSON.stringify(coverPreferences, null, 2));
    return true;
  } catch (err) {
    console.error('Error saving cover preferences:', err);
    return false;
  }
}

function naturalSort(a, b) {
  const ax = [], bx = [];
  
  a.replace(/(\d+)|(\D+)/g, (_, $1, $2) => { ax.push([$1 || Infinity, $2 || ""]) });
  b.replace(/(\d+)|(\D+)/g, (_, $1, $2) => { bx.push([$1 || Infinity, $2 || ""]) });
  
  while(ax.length && bx.length) {
    const an = ax.shift();
    const bn = bx.shift();
    const nn = (an[0] - bn[0]) || an[1].localeCompare(bn[1]);
    if(nn) return nn;
  }
  
  return ax.length - bx.length;
}

async function generateThumbnail(pdfPath, outputPath) {
  try {
    await mkdir(dirname(outputPath), { recursive: true });
    const cmd = `convert -density 150 "${pdfPath.replace(/"/g, '\\"')}[0]" -resize 400x600 -quality 85 "${outputPath.replace(/"/g, '\\"')}"`;
    await execAsync(cmd);
    return true;
  } catch (error) {
    console.error('Error generating thumbnail for', basename(pdfPath), ':', error.message);
    return false;
  }
}

function sanitizeForFilename(name) {
  return name.replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '');
}

function getSeriesThumbPath(seriesName) {
  const sanitized = sanitizeForFilename(seriesName);
  return join(THUMB_BASE_PATH, seriesName, `${sanitized}_Series.jpg`);
}

function getFolderThumbPath(seriesName, relativeFolderPath) {
  const folderName = basename(relativeFolderPath);
  const sanitized = sanitizeForFilename(folderName);
  const thumbDir = join(THUMB_BASE_PATH, seriesName, dirname(relativeFolderPath));
  return join(thumbDir, `${sanitized}_Folder.jpg`);
}

function getPdfThumbPath(seriesName, relativePdfPath) {
  const pdfName = basename(relativePdfPath, '.pdf');
  const sanitized = sanitizeForFilename(pdfName);
  const thumbDir = join(THUMB_BASE_PATH, seriesName, dirname(relativePdfPath));
  return join(thumbDir, `${sanitized}.jpg`);
}

app.use(express.static('public'));
app.use('/thumbnails', express.static(THUMB_BASE_PATH));

app.post('/api/set-cover', async (req, res) => {
  try {
    const { seriesName, folderPath, pdfPath } = req.body;
    
    if (!seriesName || !pdfPath) {
      return res.status(400).json({ error: 'Missing seriesName or pdfPath' });
    }
    
    const prefKey = folderPath ? `${seriesName}/${folderPath}` : seriesName;
    coverPreferences[prefKey] = pdfPath;
    
    let thumbPath;
    if (folderPath) {
      thumbPath = getFolderThumbPath(seriesName, folderPath);
    } else {
      thumbPath = getSeriesThumbPath(seriesName);
    }
    
    if (existsSync(thumbPath)) {
      await unlink(thumbPath);
      console.log('Deleted old thumbnail:', thumbPath);
    }
    
    const fullPdfPath = join(LIBRARY_PATH, seriesName, pdfPath);
    console.log('Generating new cover from:', fullPdfPath);
    const generated = await generateThumbnail(fullPdfPath, thumbPath);
    
    if (!generated) {
      console.error('Failed to generate new thumbnail');
    }
    
    const saved = await saveCoverPreferences();
    if (saved) {
      res.json({ success: true, message: 'Cover preference saved and thumbnail regenerated' });
    } else {
      res.status(500).json({ error: 'Failed to save preference' });
    }
  } catch (error) {
    console.error('Error setting cover:', error);
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/library', async (req, res) => {
  try {
    const series = [];
    const topLevelDirs = await readdir(LIBRARY_PATH);
    
    for (const dir of topLevelDirs) {
      const dirPath = join(LIBRARY_PATH, dir);
      try {
        const stats = await stat(dirPath);
        if (stats.isDirectory()) {
          const structure = await buildFolderStructure(dirPath, '', dir);
          
          if (structure.pdfs.length > 0 || structure.folders.length > 0) {
            let coverUrl = null;
            const thumbPath = getSeriesThumbPath(dir);
            
            let preferredPdf = coverPreferences[dir];
            let pdfToUse = preferredPdf || findFirstPdf(structure);
            
            if (!existsSync(thumbPath) && pdfToUse) {
              const firstPdfPath = join(LIBRARY_PATH, dir, pdfToUse);
              console.log('Generating series thumbnail for', dir);
              const generated = await generateThumbnail(firstPdfPath, thumbPath);
              if (generated) {
                coverUrl = `/thumbnails/${dir}/${sanitizeForFilename(dir)}_Series.jpg`;
              }
            } else if (existsSync(thumbPath)) {
              coverUrl = `/thumbnails/${dir}/${sanitizeForFilename(dir)}_Series.jpg`;
            }
            
            series.push({
              id: sanitizeForFilename(dir),
              name: dir,
              seriesName: dir,
              path: dirPath,
              cover: coverUrl,
              hasCustomCover: !!coverPreferences[dir],
              ...structure
            });
          }
        }
      } catch (err) {
        console.log('Skipping', dir, err.message);
      }
    }
    
    series.sort((a, b) => naturalSort(a.name, b.name));
    res.json(series);
  } catch (error) {
    console.error('Error scanning library:', error);
    res.status(500).json({ error: error.message });
  }
});

function findFirstPdf(structure) {
  if (structure.pdfs.length > 0) {
    return structure.pdfs[0].relativePath;
  }
  for (const folder of structure.folders) {
    const pdf = findFirstPdf(folder);
    if (pdf) return pdf;
  }
  return null;
}

async function buildFolderStructure(dir, relativePath, seriesName) {
  const structure = {
    pdfs: [],
    folders: []
  };
  
  try {
    const items = await readdir(dir);
    
    for (const item of items) {
      const fullPath = join(dir, item);
      const itemRelativePath = relativePath ? join(relativePath, item) : item;
      
      try {
        const stats = await stat(fullPath);
        
        if (stats.isDirectory()) {
          const subStructure = await buildFolderStructure(fullPath, itemRelativePath, seriesName);
          
          if (subStructure.pdfs.length > 0 || subStructure.folders.length > 0) {
            let folderCover = null;
            const thumbPath = getFolderThumbPath(seriesName, itemRelativePath);
            
            const prefKey = `${seriesName}/${itemRelativePath}`;
            let preferredPdf = coverPreferences[prefKey];
            let pdfToUse = preferredPdf || findFirstPdf(subStructure);
            
            if (!existsSync(thumbPath) && pdfToUse) {
              const firstPdfPath = join(LIBRARY_PATH, seriesName, pdfToUse);
              console.log('Generating folder thumbnail for', itemRelativePath);
              const generated = await generateThumbnail(firstPdfPath, thumbPath);
              if (generated) {
                const sanitized = sanitizeForFilename(basename(itemRelativePath));
                const relativeThumbPath = relativePath ? join(relativePath, `${sanitized}_Folder.jpg`) : `${sanitized}_Folder.jpg`;
                folderCover = `/thumbnails/${seriesName}/${relativeThumbPath}`;
              }
            } else if (existsSync(thumbPath)) {
              const sanitized = sanitizeForFilename(basename(itemRelativePath));
              const relativeThumbPath = relativePath ? join(relativePath, `${sanitized}_Folder.jpg`) : `${sanitized}_Folder.jpg`;
              folderCover = `/thumbnails/${seriesName}/${relativeThumbPath}`;
            }
            
            structure.folders.push({
              name: item,
              path: itemRelativePath,
              relativePath: itemRelativePath,
              seriesName: seriesName,
              cover: folderCover,
              hasCustomCover: !!coverPreferences[prefKey],
              ...subStructure
            });
          }
        } else if (extname(item).toLowerCase() === '.pdf') {
          structure.pdfs.push({
            name: basename(item),
            path: join('/', seriesName, itemRelativePath),
            relativePath: itemRelativePath,
            seriesName: seriesName,
            size: formatFileSize(stats.size)
          });
        }
      } catch (err) {
        console.log('Error reading', item, err.message);
      }
    }
  } catch (err) {
    console.log('Error reading directory', dir, err.message);
  }
  
  structure.folders.sort((a, b) => naturalSort(a.name, b.name));
  structure.pdfs.sort((a, b) => naturalSort(a.name, b.name));
  
  return structure;
}

app.get('/api/pdf-thumbnail', async (req, res) => {
  try {
    const pdfPath = req.query.path;
    const seriesName = req.query.series;
    
    if (!pdfPath || !seriesName) {
      return res.status(400).json({ error: 'Missing path or series parameter' });
    }
    
    const pathParts = pdfPath.split('/').filter(p => p);
    const relativePath = pathParts.slice(1).join('/');
    
    const fullPdfPath = join(LIBRARY_PATH, pdfPath);
    const thumbPath = getPdfThumbPath(seriesName, relativePath);
    
    if (!existsSync(thumbPath)) {
      console.log('Generating PDF thumbnail for', basename(pdfPath));
      const generated = await generateThumbnail(fullPdfPath, thumbPath);
      if (generated) {
        const pdfName = basename(relativePath, '.pdf');
        const sanitized = sanitizeForFilename(pdfName);
        const thumbRelativePath = join(dirname(relativePath), `${sanitized}.jpg`);
        res.json({ thumbnail: `/thumbnails/${seriesName}/${thumbRelativePath}` });
      } else {
        res.json({ thumbnail: null });
      }
    } else {
      const pdfName = basename(relativePath, '.pdf');
      const sanitized = sanitizeForFilename(pdfName);
      const thumbRelativePath = join(dirname(relativePath), `${sanitized}.jpg`);
      res.json({ thumbnail: `/thumbnails/${seriesName}/${thumbRelativePath}` });
    }
  } catch (error) {
    console.error('Error generating PDF thumbnail:', error);
    res.status(500).json({ error: error.message });
  }
});

function formatFileSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

app.get('/pdf/*', (req, res) => {
  const pdfPath = join(LIBRARY_PATH, req.params[0]);
  res.sendFile(pdfPath);
});

app.listen(PORT, '0.0.0.0', () => {
  console.log('TTRPG Library server running on port', PORT);
  console.log('Library path:', LIBRARY_PATH);
});
