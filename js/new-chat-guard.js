(function () {
  function forceNewChat(event) {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
      if (event.stopImmediatePropagation) event.stopImmediatePropagation();
    }
    if (event && typeof confirmSirenaDraftDiscard === "function" && !confirmSirenaDraftDiscard()) return;
    try {
      if (typeof window.sirenaStartNewChat === "function") window.sirenaStartNewChat();
    } catch (error) { console.error("SIRENA new chat:", error); }
    var get = function (id) { return document.getElementById(id); };
    var chat = get("chat"); if (chat) chat.replaceChildren();
    var prompt = get("prompt"); if (prompt) { prompt.value = ""; prompt.style.height = ""; }
    var name = get("pageName"); if (name) name.textContent = "Новый чат";
    ["hero","agents","agentTitle","suggestions"].forEach(function(id) {
      var node=get(id); if(node) node.style.display="";
    });
    var composer=document.querySelector(".composer"); if(composer) composer.style.display="flex";
    var footer=document.querySelector(".footer"); if(footer) footer.style.display="block";
    document.querySelectorAll(".view").forEach(function(view) {
      view.classList.toggle("active",view.id==="chatView");
    });
    document.body.classList.remove("multi-ai-mode","origin-mode");
    document.querySelectorAll(".nav-btn").forEach(function(button) {
      button.classList.toggle("active",button.dataset.view==="chatView");
    });
    ["multiAiOption","sidebarMultiAi","multiLaunch"].forEach(function(id) {
      var node=get(id); if(node) node.classList.remove("active","multi-active");
    });
    var sidebar=get("sidebar"); if(sidebar) sidebar.classList.remove("open");
    var attach=get("attachPicker"); if(attach) attach.classList.remove("open");
    if(prompt) prompt.focus();
  }
  document.addEventListener("click",function(event) {
    var button=event.target && event.target.closest ? event.target.closest("#newChatBtn, #newChatSidebar") : null;
    if(button) forceNewChat(event);
  },true);
  window.sirenaForceNewChat=forceNewChat;
})();
