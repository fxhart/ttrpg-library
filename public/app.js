const { useState, useEffect } = React;

const PDFThumbnail = ({ pdf, seriesName }) => {
  const [thumbnail, setThumbnail] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadThumbnail = async () => {
      try {
        const response = await fetch(`/api/pdf-thumbnail?path=${encodeURIComponent(pdf.path)}&series=${encodeURIComponent(seriesName)}`);
        const data = await response.json();
        setThumbnail(data.thumbnail);
      } catch (err) {
        console.error('Failed to load thumbnail:', err);
      } finally {
        setLoading(false);
      }
    };
    loadThumbnail();
  }, [pdf.path, seriesName]);

  if (loading) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-gray-800">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500"></div>
      </div>
    );
  }

  if (thumbnail) {
    return <img src={thumbnail} alt={pdf.name} className="w-full h-full object-cover" />;
  }

  return (
    <div className="w-full h-full flex items-center justify-center">
      <svg className="w-12 h-12 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
      </svg>
    </div>
  );
};

const CoverPickerModal = ({ isOpen, onClose, pdfs, seriesName, folderPath, currentFolder, onCoverSelected }) => {
  const [selectedPdf, setSelectedPdf] = useState(null);
  const [saving, setSaving] = useState(false);

  if (!isOpen) return null;

  const handleSave = async () => {
    if (!selectedPdf) return;
    
    setSaving(true);
    try {
      const response = await fetch('/api/set-cover', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          seriesName: seriesName,
          folderPath: folderPath,
          pdfPath: selectedPdf.relativePath
        })
      });
      
      if (response.ok) {
        onCoverSelected(selectedPdf);
        onClose();
      } else {
        alert('Failed to save cover preference');
      }
    } catch (err) {
      console.error('Error saving cover:', err);
      alert('Error saving cover preference');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-gray-800 rounded-lg max-w-6xl w-full max-h-[90vh] overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="p-6 border-b border-gray-700 flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-bold text-white">Choose Cover for {currentFolder}</h2>
            <p className="text-gray-400 text-sm mt-1">Click on a PDF thumbnail to select it as the cover</p>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-white transition"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        
        <div className="p-6 overflow-y-auto max-h-[calc(90vh-200px)]">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
            {pdfs.map((pdf, idx) => (
              <div
                key={idx}
                onClick={() => setSelectedPdf(pdf)}
                className={`cursor-pointer group ${selectedPdf?.relativePath === pdf.relativePath ? 'ring-4 ring-blue-500 ring-offset-4 ring-offset-gray-800' : ''}`}
              >
                <div className="relative aspect-[2/3] bg-gray-700 rounded-lg overflow-hidden mb-2 border-2 border-gray-600 group-hover:border-blue-400 transition">
                  <PDFThumbnail pdf={pdf} seriesName={seriesName} />
                </div>
                <p className="text-sm text-white truncate" title={pdf.name}>{pdf.name}</p>
              </div>
            ))}
          </div>
        </div>
        
        <div className="p-6 border-t border-gray-700 flex justify-end gap-4">
          <button
            onClick={onClose}
            className="px-6 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg transition"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={!selectedPdf || saving}
            className="px-6 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving ? 'Saving...' : 'Set as Cover'}
          </button>
        </div>
      </div>
    </div>
  );
};

const PDFLibraryViewer = () => {
  const [series, setSeries] = useState([]);
  const [navigationStack, setNavigationStack] = useState([]);
  const [viewMode, setViewMode] = useState('grid');
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showCoverPicker, setShowCoverPicker] = useState(false);
  const [coverPickerData, setCoverPickerData] = useState(null);

  useEffect(() => {
    loadLibrary();
  }, []);

  const loadLibrary = async () => {
    try {
      const response = await fetch('/api/library');
      if (!response.ok) throw new Error('Failed to load library');
      const data = await response.json();
      setSeries(data);
      setLoading(false);
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  };

  const openPDF = (pdf) => {
    window.open(`/pdf${pdf.path}`, '_blank');
  };

  const navigateInto = (name, folders, pdfs, cover, seriesName) => {
    setNavigationStack([...navigationStack, { name, folders, pdfs, cover, seriesName }]);
    setSearchTerm('');
  };

  const navigateBack = () => {
    if (navigationStack.length > 0) {
      const newStack = [...navigationStack];
      newStack.pop();
      setNavigationStack(newStack);
      setSearchTerm('');
    }
  };

  const navigateToBreadcrumb = (index) => {
    if (index === -1) {
      setNavigationStack([]);
    } else {
      setNavigationStack(navigationStack.slice(0, index + 1));
    }
    setSearchTerm('');
  };

  const openCoverPicker = () => {
    const currentLevel = navigationStack[navigationStack.length - 1];
    const seriesName = navigationStack[0]?.seriesName;
    
    // Get folder path (everything except the series name)
    const folderPath = navigationStack.length > 1 
      ? navigationStack.slice(1).map(n => n.name).join('/')
      : null;
    
    // Collect all PDFs from current level and subfolders
    const allPdfs = getAllPdfs(currentLevel);
    
    setCoverPickerData({
      pdfs: allPdfs,
      seriesName: seriesName,
      folderPath: folderPath,
      currentFolder: currentLevel.name
    });
    setShowCoverPicker(true);
  };

  const getAllPdfs = (level) => {
    let pdfs = [...level.pdfs];
    
    for (const folder of level.folders || []) {
      pdfs = pdfs.concat(getAllPdfs(folder));
    }
    
    return pdfs;
  };

  const handleCoverSelected = async () => {
    // Reload library to get updated cover
    await loadLibrary();
    setShowCoverPicker(false);
  };

  const currentLevel = navigationStack.length > 0 ? navigationStack[navigationStack.length - 1] : null;
  const currentSeriesName = navigationStack.length > 0 ? navigationStack[0].seriesName : null;
  
  const filteredSeries = series.filter(s => 
    s.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const filteredFolders = currentLevel ? 
    currentLevel.folders.filter(f => f.name.toLowerCase().includes(searchTerm.toLowerCase())) : [];
  
  const filteredPDFs = currentLevel ?
    currentLevel.pdfs.filter(pdf => pdf.name.toLowerCase().includes(searchTerm.toLowerCase())) : [];

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen bg-gray-900">
        <div className="text-white text-xl">Loading library...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-screen bg-gray-900">
        <div className="text-red-400 text-xl">Error: {error}</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-900 text-white">
      <header className="bg-gray-800 border-b border-gray-700 sticky top-0 z-10">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <svg className="w-8 h-8 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
              </svg>
              <h1 className="text-2xl font-bold">TTRPG Library</h1>
            </div>
            <div className="flex items-center gap-3">
              {navigationStack.length > 0 && (
                <button
                  onClick={openCoverPicker}
                  className="flex items-center gap-2 px-4 py-2 bg-purple-600 hover:bg-purple-500 rounded-lg transition"
                  title="Edit Cover"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                  Edit Cover
                </button>
              )}
              {navigationStack.length > 0 && (
                <button
                  onClick={navigateBack}
                  className="flex items-center gap-2 px-4 py-2 bg-gray-700 hover:bg-gray-600 rounded-lg transition"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                  </svg>
                  Back
                </button>
              )}
            </div>
          </div>

          {navigationStack.length > 0 && (
            <div className="flex items-center gap-2 mb-4 text-sm overflow-x-auto">
              <button
                onClick={() => navigateToBreadcrumb(-1)}
                className="text-blue-400 hover:text-blue-300 transition whitespace-nowrap"
              >
                Library
              </button>
              {navigationStack.map((crumb, index) => (
                <React.Fragment key={index}>
                  <svg className="w-4 h-4 text-gray-600 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                  <button
                    onClick={() => navigateToBreadcrumb(index)}
                    className={`${index === navigationStack.length - 1 ? 'text-white' : 'text-blue-400 hover:text-blue-300'} transition whitespace-nowrap`}
                  >
                    {crumb.name}
                  </button>
                </React.Fragment>
              ))}
            </div>
          )}
          
          <div className="flex items-center gap-4">
            <div className="flex-1 relative">
              <svg className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                type="text"
                placeholder={currentLevel ? "Search..." : "Search series..."}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2 bg-gray-700 border border-gray-600 rounded-lg focus:outline-none focus:border-blue-500 text-white"
              />
            </div>
            {currentLevel && (
              <div className="flex gap-2">
                <button
                  onClick={() => setViewMode('grid')}
                  className={`p-2 rounded-lg transition ${viewMode === 'grid' ? 'bg-blue-600' : 'bg-gray-700 hover:bg-gray-600'}`}
                  title="Grid View"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
                  </svg>
                </button>
                <button
                  onClick={() => setViewMode('list')}
                  className={`p-2 rounded-lg transition ${viewMode === 'list' ? 'bg-blue-600' : 'bg-gray-700 hover:bg-gray-600'}`}
                  title="List View"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                  </svg>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        {navigationStack.length === 0 ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-6">
            {filteredSeries.map(s => (
              <div
                key={s.id}
                onClick={() => navigateInto(s.name, s.folders, s.pdfs, s.cover, s.seriesName)}
                className="cursor-pointer group"
              >
                <div className="relative aspect-[2/3] bg-gray-800 rounded-lg overflow-hidden mb-3 border-2 border-gray-700 group-hover:border-blue-500 transition">
                  {s.cover ? (
                    <img src={s.cover} alt={s.name} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center">
                      <svg className="w-16 h-16 text-gray-600 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
                      </svg>
                      <span className="text-gray-500 text-sm">Series</span>
                    </div>
                  )}
                  <div className="absolute inset-0 bg-black bg-opacity-0 group-hover:bg-opacity-30 transition flex items-center justify-center">
                    <svg className="w-12 h-12 text-white opacity-0 group-hover:opacity-100 transition" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </div>
                </div>
                <h3 className="font-semibold text-center group-hover:text-blue-400 transition">{s.name}</h3>
                <p className="text-sm text-gray-400 text-center">
                  {s.pdfs.length} PDFs {s.folders.length > 0 && `· ${s.folders.length} folders`}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <div>
            <div className="mb-6">
              <h2 className="text-3xl font-bold mb-2">{currentLevel.name}</h2>
              <p className="text-gray-400">
                {filteredPDFs.length} PDFs
                {filteredFolders.length > 0 && ` · ${filteredFolders.length} folders`}
              </p>
            </div>

            {viewMode === 'grid' ? (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4">
                {filteredFolders.map((folder, idx) => (
                  <div
                    key={`folder-${idx}`}
                    onClick={() => navigateInto(folder.name, folder.folders, folder.pdfs, folder.cover, currentSeriesName)}
                    className="cursor-pointer group"
                  >
                    <div className="relative aspect-[2/3] bg-gray-800 rounded-lg overflow-hidden mb-2 border-2 border-gray-700 group-hover:border-blue-500 transition">
                      {folder.cover ? (
                        <img src={folder.cover} alt={folder.name} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center">
                          <svg className="w-12 h-12 text-blue-500 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
                          </svg>
                        </div>
                      )}
                      <div className="absolute inset-0 bg-black bg-opacity-0 group-hover:bg-opacity-30 transition flex items-center justify-center">
                        <svg className="w-10 h-10 text-white opacity-0 group-hover:opacity-100 transition" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                        </svg>
                      </div>
                    </div>
                    <h4 className="text-sm font-medium truncate group-hover:text-blue-400 transition" title={folder.name}>
                      📁 {folder.name}
                    </h4>
                    <p className="text-xs text-gray-500">{folder.pdfs.length} files</p>
                  </div>
                ))}

                {filteredPDFs.map((pdf, idx) => (
                  <div key={`pdf-${idx}`} className="group cursor-pointer" onClick={() => openPDF(pdf)}>
                    <div className="relative aspect-[2/3] bg-gray-800 rounded-lg overflow-hidden mb-2 border-2 border-gray-700 group-hover:border-blue-500 transition">
                      <PDFThumbnail pdf={pdf} seriesName={currentSeriesName} />
                      <div className="absolute inset-0 bg-black bg-opacity-0 group-hover:bg-opacity-50 transition flex items-center justify-center">
                        <span className="text-white opacity-0 group-hover:opacity-100 transition text-sm">Open PDF</span>
                      </div>
                    </div>
                    <h4 className="text-sm font-medium truncate group-hover:text-blue-400 transition" title={pdf.name}>{pdf.name}</h4>
                    <p className="text-xs text-gray-500">{pdf.size}</p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-2">
                {filteredFolders.map((folder, idx) => (
                  <div
                    key={`folder-${idx}`}
                    onClick={() => navigateInto(folder.name, folder.folders, folder.pdfs, folder.cover, currentSeriesName)}
                    className="flex items-center gap-4 p-4 bg-gray-800 rounded-lg hover:bg-gray-750 transition cursor-pointer group"
                  >
                    <div className="w-12 h-16 bg-gray-700 rounded flex items-center justify-center flex-shrink-0">
                      <svg className="w-8 h-8 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
                      </svg>
                    </div>
                    <div className="flex-1 min-w-0">
                      <h4 className="font-medium truncate group-hover:text-blue-400 transition">📁 {folder.name}</h4>
                      <p className="text-sm text-gray-400">{folder.pdfs.length} files</p>
                    </div>
                    <svg className="w-5 h-5 text-gray-600 group-hover:text-blue-400 transition" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </div>
                ))}

                {filteredPDFs.map((pdf, idx) => (
                  <div
                    key={`pdf-${idx}`}
                    onClick={() => openPDF(pdf)}
                    className="flex items-center gap-4 p-4 bg-gray-800 rounded-lg hover:bg-gray-750 transition cursor-pointer group"
                  >
                    <div className="w-12 h-16 bg-gray-700 rounded flex items-center justify-center flex-shrink-0">
                      <svg className="w-6 h-6 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                      </svg>
                    </div>
                    <div className="flex-1 min-w-0">
                      <h4 className="font-medium truncate group-hover:text-blue-400 transition">{pdf.name}</h4>
                      <p className="text-sm text-gray-400">{pdf.path}</p>
                    </div>
                    <div className="text-sm text-gray-500">{pdf.size}</div>
                    <svg className="w-5 h-5 text-gray-600 group-hover:text-blue-400 transition" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {coverPickerData && (
        <CoverPickerModal
          isOpen={showCoverPicker}
          onClose={() => setShowCoverPicker(false)}
          pdfs={coverPickerData.pdfs}
          seriesName={coverPickerData.seriesName}
          folderPath={coverPickerData.folderPath}
          currentFolder={coverPickerData.currentFolder}
          onCoverSelected={handleCoverSelected}
        />
      )}
    </div>
  );
};

ReactDOM.render(<PDFLibraryViewer />, document.getElementById('root'));
