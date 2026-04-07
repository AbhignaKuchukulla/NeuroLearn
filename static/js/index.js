(function () {
  "use strict";

  function createNeuronAnimation(containerId, neuronCount, top, left) {
    var container = document.getElementById(containerId);
    if (!container) return;
    container.style.top = top + "px";
    container.style.left = left + "px";

    for (var i = 0; i < neuronCount; i++) {
      var neuron = document.createElement("div");
      neuron.className = "neuron";
      neuron.style.left = Math.random() * 100 + "px";
      neuron.style.top = Math.random() * 100 + "px";
      neuron.style.animationDelay = Math.random() * 2 + "s";
      container.appendChild(neuron);
    }

    var neurons = container.querySelectorAll(".neuron");
    for (var i = 0; i < neurons.length; i++) {
      for (var j = i + 1; j < neurons.length; j++) {
        if (Math.random() > 0.7) {
          var neuron1 = neurons[i];
          var neuron2 = neurons[j];
          var x1 = parseFloat(neuron1.style.left) || 0;
          var y1 = parseFloat(neuron1.style.top) || 0;
          var x2 = parseFloat(neuron2.style.left) || 0;
          var y2 = parseFloat(neuron2.style.top) || 0;
          var distance = Math.sqrt(Math.pow(x2 - x1, 2) + Math.pow(y2 - y1, 2));

          if (distance < 70) {
            var connection = document.createElement("div");
            connection.className = "neuron-connection";
            var angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
            connection.style.width = distance + "px";
            connection.style.left = x1 + "px";
            connection.style.top = y1 + "px";
            connection.style.transform = "rotate(" + angle + "deg)";
            connection.style.opacity = 0.3 + Math.random() * 0.4;
            container.appendChild(connection);
          }
        }
      }
    }
  }

  function createFloatingParticles() {
    var particlesContainer = document.createElement("div");
    particlesContainer.style.position = "fixed";
    particlesContainer.style.top = "0";
    particlesContainer.style.left = "0";
    particlesContainer.style.width = "100%";
    particlesContainer.style.height = "100%";
    particlesContainer.style.pointerEvents = "none";
    particlesContainer.style.zIndex = "-1";
    document.body.appendChild(particlesContainer);

    var particleCount = 30;
    for (var i = 0; i < particleCount; i++) {
      var size = Math.random() * 10 + 2;
      var particle = document.createElement("div");
      particle.style.position = "absolute";
      particle.style.width = size + "px";
      particle.style.height = size + "px";
      particle.style.background = "hsl(" + (Math.random() * 60 + 200) + ", 70%, 70%)";
      particle.style.borderRadius = "50%";
      particle.style.opacity = "0.3";
      particle.style.left = Math.random() * 100 + "vw";
      particle.style.top = Math.random() * 100 + "vh";
      var duration = Math.random() * 20 + 10;
      particle.style.animation = "float " + duration + "s infinite linear";
      particle.style.animationDelay = Math.random() * 5 + "s";
      particlesContainer.appendChild(particle);
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    createNeuronAnimation("neuron1", 20, 100, 200);
    createNeuronAnimation("neuron2", 15, 300, 400);
    createNeuronAnimation("neuron3", 25, 500, 100);

    var featureCards = document.querySelectorAll(".feature-card");
    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("visible");
          }
        });
      },
      { threshold: 0.1 }
    );

    featureCards.forEach(function (card) {
      observer.observe(card);
      card.style.animationDelay = Math.random() * 0.5 + "s";
    });

    var buttons = document.querySelectorAll(".btn");
    buttons.forEach(function (button) {
      button.addEventListener("mouseenter", function (e) {
        var x = e.pageX - this.offsetLeft;
        var y = e.pageY - this.offsetTop;
        var ripple = document.createElement("span");
        ripple.style.left = x + "px";
        ripple.style.top = y + "px";
        ripple.className = "ripple";
        this.appendChild(ripple);
        setTimeout(function () {
          ripple.remove();
        }, 1000);
      });
    });

    createFloatingParticles();
  });
})();
