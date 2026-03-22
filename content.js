document.addEventListener('keydown', function(event) {
  // Trigger only on lowercase "h" without modifiers
  if (event.key === 'h' && !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey) {
    // Avoid triggering if the user is typing in an input field
    const target = event.target;
    if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
      return;
    }

    const selection = window.getSelection();

    // Check if there is an active text selection
    if (selection && selection.rangeCount > 0 && !selection.isCollapsed) {
      const selectedText = selection.toString().trim();

      if (selectedText.length > 0) {
        // Prevent default action since we are handling highlighting
        event.preventDefault();

        const range = selection.getRangeAt(0);
        const container = range.commonAncestorContainer;
        const element = container.nodeType === Node.ELEMENT_NODE ? container : container.parentElement;

        // Calculate contrasting colors for readability based on text container
        const colors = getHighlightColors(element);

        try {
          // Robustly apply marks to all selected text nodes (fixing complex site bugs)
          const highlightedMarks = safeHighlight(range, colors.bg, colors.text);
          
          if (highlightedMarks.length > 0) {
            // Determine CSS selector using the first mark's parent
            let cssSelector = '';
            if (highlightedMarks[0].parentElement) {
              cssSelector = getCssSelector(highlightedMarks[0].parentElement);
            }
            
            // Save to chrome.storage.local
            const highlightData = {
              url: window.location.href,
              selector: cssSelector,
              text: selectedText
            };
            
            chrome.storage.local.get({ highlights: [] }, function(result) {
              const highlights = result.highlights;
              highlights.push(highlightData);
              chrome.storage.local.set({ highlights }, function() {
                console.log('Highlight stored permanently:', highlightData);
              });
            });

            // Clear selection for better UX
            selection.removeAllRanges();
          }

        } catch (e) {
          console.warn("Text Highlighter: Could not apply highlight.", e);
        }
      }
    }
  }
});

// Helper: Calculate highlight contrasting colors
function getHighlightColors(element) {
  if (!element) return { bg: '#FFFF00', text: '#000000' };
  
  const style = window.getComputedStyle(element);
  const color = style.color; // Usually in rgb() or rgba()
  const match = color.match(/\d+/g);
  
  if (!match) return { bg: '#FFFF00', text: '#000000' };

  const r = parseInt(match[0], 10);
  const g = parseInt(match[1], 10);
  const b = parseInt(match[2], 10);

  // Calculate relative luminance (YIQ formula)
  const yiq = ((r * 299) + (g * 587) + (b * 114)) / 1000;
  
  // If the background is very dark, text is light -> Use a dark background for highlight
  if (yiq >= 128) { // Text is Light
    return { bg: '#4A4A00', text: '#FFFFFF' }; // Dark olive/yellow
  } else { // Text is Dark
    return { bg: '#FFFF00', text: '#000000' }; // Standard bright yellow
  }
}

// Helper: Safely wrap all text nodes in the selection to fix nested elements (e.g., Reddit, Perplexity)
function safeHighlight(range, bgColor, textColor) {
  const textNodes = getTextNodesInRange(range);
  if (textNodes.length === 0) return [];

  const marks = [];

  for (let i = 0; i < textNodes.length; i++) {
    const node = textNodes[i];
    
    // Skip completely empty text nodes
    if (node.nodeValue.trim() === '') continue;

    const mark = createMarkElement(bgColor, textColor);

    // Precise containment check
    const isStartNode = (node === range.startContainer);
    const isEndNode = (node === range.endContainer);

    if (isStartNode && isEndNode) {
      // The entire highlight selection is wrapped completely inside this single text block
      const startSplit = node.splitText(range.startOffset);
      startSplit.splitText(range.endOffset - range.startOffset);
      
      mark.appendChild(startSplit.cloneNode(true));
      startSplit.parentNode.replaceChild(mark, startSplit);
      marks.push(mark);
    } 
    else if (isStartNode) {
      // It's the beginning of the selection boundary (meaning only the right side is highlighted)
      const splitNode = node.splitText(range.startOffset);
      mark.appendChild(splitNode.cloneNode(true));
      splitNode.parentNode.replaceChild(mark, splitNode);
      marks.push(mark);
    } 
    else if (isEndNode) {
      // It's the end of the selection bounday (meaning only the left side is highlighted)
      node.splitText(range.endOffset); 
      mark.appendChild(node.cloneNode(true));
      node.parentNode.replaceChild(mark, node);
      marks.push(mark);
    } 
    else {
      // The node is entirely within the central mass of the selection area
      mark.appendChild(node.cloneNode(true));
      node.parentNode.replaceChild(mark, node);
      marks.push(mark);
    }
  }

  return marks;
}

function createMarkElement(bgColor, textColor) {
  const mark = document.createElement('mark');
  mark.className = 'antigravity-highlight';
  mark.style.backgroundColor = bgColor;
  mark.style.color = textColor;
  return mark;
}

// Helper: robustly find intersecting text nodes
function getTextNodesInRange(range) {
  const textNodes = [];
  const walk = document.createTreeWalker(
    range.commonAncestorContainer,
    NodeFilter.SHOW_TEXT,
    {
      acceptNode: function(node) {
        // We defer to the native Range.intersectsNode. This is incredibly stable against React/Shadow boundaries
        if (range.intersectsNode(node)) {
          return NodeFilter.FILTER_ACCEPT;
        }
        return NodeFilter.FILTER_REJECT;
      }
    }
  );

  let node;
  while ((node = walk.nextNode())) {
    textNodes.push(node);
  }
  return textNodes;
}

// Helper function to generate a CSS path for persistence
function getCssSelector(el) {
  if (!(el instanceof Element)) return '';
  const path = [];
  while (el.nodeType === Node.ELEMENT_NODE) {
    let selector = el.nodeName.toLowerCase();
    if (el.id) {
      selector += '#' + el.id;
      path.unshift(selector);
      break;
    } else {
      let sibling = el, nth = 1;
      while (sibling = sibling.previousElementSibling) {
        if (sibling.nodeName.toLowerCase() === selector) {
           nth++;
        }
      }
      if (nth !== 1) {
        selector += ":nth-of-type(" + nth + ")";
      }
    }
    path.unshift(selector);
    el = el.parentNode;
  }
  return path.join(" > ");
}
