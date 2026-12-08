// Saves a file the API sent as a blob (axios responseType: 'blob'), using the server's file name when it gives one.
export function saveBlobResponse(response, fallbackName) {
  const disposition = response.headers?.['content-disposition'] || '';
  const name = /filename="?([^";]+)"?/i.exec(disposition)?.[1] || fallbackName;
  const url = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return name;
}

// A failed blob request carries its JSON error as a Blob; read its { message } for errorMessage().
export async function blobErrorMessage(err, fallback) {
  const data = err?.response?.data;
  if (data instanceof Blob) {
    try { return JSON.parse(await data.text()).message || fallback; } catch { return fallback; }
  }
  if (!err?.response) return "Can't reach the server. Please check your connection and try again.";
  return data?.message || fallback;
}
