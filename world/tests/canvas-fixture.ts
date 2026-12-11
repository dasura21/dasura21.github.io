// Headless Three geometry tests only need the vector and text calls used by
// the in-world signs. The resulting textures are inspected in the browser.
export const canvasDocument={
  createElement(){
    return {width:0,height:0,getContext(){return {
      fillRect(){},fillText(){},save(){},restore(){},translate(){},beginPath(){},
      lineTo(){},moveTo(){},closePath(){},stroke(){},fill(){}
    };}};
  }
};
