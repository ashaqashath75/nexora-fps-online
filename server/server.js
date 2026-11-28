
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

const rooms = new Map();
const MAX_PLAYERS = 24;
const TEAM_LIMIT = 12;
const MAP_WIDTH = 2400;
const MAP_HEIGHT = 1500;

function getRoom(id) {
  if (!rooms.has(id)) rooms.set(id, { players: {} });
  return rooms.get(id);
}

function countTeam(room, team) {
  return Object.values(room.players).filter(p => p.team === team).length;
}

function safeNumber(value, fallback = 0) {
  return Number.isFinite(value) ? value : fallback;
}

io.on("connection", socket => {
  console.log("Connected:", socket.id);

  socket.on("joinRoom", roomId => {
    if (socket.data.roomId) return;
    if (typeof roomId !== "string" || !roomId.trim() || roomId.length > 40) return;

    const room = getRoom(roomId);
    if (Object.keys(room.players).length >= MAX_PLAYERS) {
      socket.emit("roomFull");
      return;
    }

    const blue = countTeam(room, "blue");
    const red = countTeam(room, "red");
    if (blue >= TEAM_LIMIT && red >= TEAM_LIMIT) {
      socket.emit("roomFull");
      return;
    }

    const team = blue <= red ? "blue" : "red";

    const player = {
      id: socket.id,
      team,
      x: team === "blue" ? 110 : MAP_WIDTH - 110,
      y: MAP_HEIGHT / 2,
      z: 0,
      a: team === "blue" ? 0 : Math.PI,
      health: 100,
      alive: true,
      character: 1,
      kills: 0,
      deaths: 0
    };

    room.players[socket.id] = player;
    socket.join(roomId);
    socket.data.roomId = roomId;

    socket.emit("joinedRoom", {
      id: socket.id,
      team,
      players: room.players
    });

    socket.to(roomId).emit("playerJoined", player);
    console.log("Joined:", socket.id, team);
  });

  socket.on("playerUpdate", data => {
    const roomId = socket.data.roomId;
    const room = rooms.get(roomId);
    const player = room?.players[socket.id];

    if (!player || !player.alive || !data) return;

    player.x = Math.max(0, Math.min(MAP_WIDTH, safeNumber(data.x, player.x)));
    player.y = Math.max(0, Math.min(MAP_HEIGHT, safeNumber(data.y, player.y)));
    player.z = Math.max(0, Math.min(100, safeNumber(data.z, player.z)));
    player.a = safeNumber(data.a, player.a);

    if (Number.isInteger(data.character) && data.character >= 0 && data.character <= 8) {
      player.character = data.character;
    }

    socket.to(roomId).emit("playerMoved", player);
  });

  socket.on("playerShoot", data => {
    const roomId = socket.data.roomId;
    const player = rooms.get(roomId)?.players[socket.id];
    if (!player || !player.alive || !data) return;

    socket.to(roomId).emit("playerShoot", {
      id: socket.id,
      x: player.x,
      y: player.y,
      z: player.z,
      a: player.a
    });
  });

  socket.on("playerHit", data => {
    const roomId = socket.data.roomId;
    const room = rooms.get(roomId);
    const attacker = room?.players[socket.id];
    const target = room?.players[data?.targetId];

    if (!attacker || !target || !attacker.alive || !target.alive) return;
    if (attacker.team === target.team) return;

    const damage = Number(data.damage);
    if (!Number.isFinite(damage) || damage <= 0 || damage > 50) return;

    target.health = Math.max(0, target.health - damage);

    if (target.health === 0) {
      target.alive = false;
      target.deaths++;
      attacker.kills++;

      io.to(roomId).emit("playerDied", {
        id: target.id,
        killer: attacker.id,
        health: 0,
        kills: attacker.kills,
        deaths: target.deaths
      });
    } else {
      io.to(roomId).emit("playerDamaged", {
        id: target.id,
        health: target.health
      });
    }
  });

  socket.on("playerRespawn", () => {
    const roomId = socket.data.roomId;
    const room = rooms.get(roomId);
    const player = room?.players[socket.id];

    if (!player || player.alive) return;

    player.health = 100;
    player.alive = true;
    player.x = player.team === "blue" ? 110 : MAP_WIDTH - 110;
    player.y = MAP_HEIGHT / 2;
    player.z = 0;

    io.to(roomId).emit("playerRespawned", player);
  });

  socket.on("disconnect", () => {
    const roomId = socket.data.roomId;
    if (!roomId) return;

    const room = rooms.get(roomId);
    if (!room) return;

    delete room.players[socket.id];
    io.to(roomId).emit("playerLeft", socket.id);

    if (Object.keys(room.players).length === 0) {
      rooms.delete(roomId);
    }

    console.log("Disconnected:", socket.id);
  });
});

app.get("/", (req, res) => {
  res.send("NEXORA FPS Online Server is running!");
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, "0.0.0.0", () => {
  console.log("NEXORA Online Server running on port " + PORT);
});
