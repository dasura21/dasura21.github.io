// Pull pixels only on request, directly after drawing the frame. The renderer
// can discard its normal framebuffer between frames, including on mobile.
export function installPostcards(button: HTMLButtonElement, frame: HTMLCanvasElement,
  render: () => void, caption: () => string) {
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      const card = document.createElement('canvas');
      const scale = Math.min(1, 1800 / Math.max(frame.width, frame.height));
      card.width = Math.max(1, Math.round(frame.width * scale));
      const pictureHeight = Math.max(1, Math.round(frame.height * scale));
      const font = Math.max(13, Math.round(card.width * .022));
      card.height = pictureHeight + Math.round(font * 3.8);
      const ink = card.getContext('2d');
      if (!ink) throw new Error('Canvas unavailable');
      render();
      ink.drawImage(frame, 0, 0, card.width, pictureHeight);
      ink.fillStyle = '#132326';
      ink.fillRect(0, pictureHeight, card.width, card.height - pictureHeight);
      ink.fillStyle = '#faf5e5';
      ink.font = '600 ' + font + 'px sans-serif';
      ink.fillText('Dasura 2047  /  Chicago Riverwalk', font, pictureHeight + font * 1.55);
      ink.fillStyle = '#bed3c9';
      ink.font = Math.round(font * .76) + 'px sans-serif';
      ink.fillText(caption(), font, pictureHeight + font * 2.85);
      await saveJPEG(card,'dasura-2047-postcard');
      button.textContent = 'Save another postcard';
    } catch {
      button.textContent = 'Postcard unavailable · try again';
    } finally {
      button.disabled = false;
    }
  });
}

export async function saveJPEG(canvas:HTMLCanvasElement,filename:string){
  const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',.94));
  if(!blob)throw new Error('Image unavailable');
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');
  link.download=filename+'.jpg';link.href=url;
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
